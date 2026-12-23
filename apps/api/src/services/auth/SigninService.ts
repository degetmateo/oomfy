import { v7 as uuidv7 } from 'uuid';
import { SigninInput } from '@oomfy/shared';
import { PostgresUserRepository } from '../../infrastructure/repositories/postgres/PostgresUserRepository.js';
import { PostgresSessionRepository } from '../../infrastructure/repositories/postgres/PostgresSessionRepository.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { PasswordHasher } from '../../infrastructure/adapters/PasswordHasher.js';
import { TokenService } from '../../infrastructure/adapters/TokenService.js';
import { UnauthorizedError, ForbiddenError } from '../../errors/AppError.js';
import { SystemSettingsService } from '../admin/SystemSettingsService.js';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { TrustScoreService } from '../security/TrustScoreService.js';

const DUMMY_PASSWORD_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKxGhu5xJ9Q6S4Q7K6vT5u1p2B1R3yQ7rQ9y.';

export class SigninService {
  public static async execute(input: SigninInput, ip: string, platform?: string): Promise<{
    accessToken: string;
    refreshToken: string;
    user: any;
  }> {
    const user = await PostgresUserRepository.findByUsernameOrEmail(input.username);
    if (!user) {
      await PasswordHasher.compare(input.password, DUMMY_PASSWORD_HASH);
      throw new UnauthorizedError('Credenciales incorrectas.');
    }

    const isValid = await PasswordHasher.compare(input.password, user.password);
    if (!isValid) {
      throw new UnauthorizedError('Credenciales incorrectas.');
    }

    if (user.status === 'pending') {
      throw new ForbiddenError('Debes activar tu cuenta antes de iniciar sesión. Revisa tu correo.');
    }

    if (user.status === 'suspended') {
      throw new ForbiddenError('Esta cuenta ha sido suspendida por incumplimiento de términos.');
    }

    const settings = await SystemSettingsService.getSettings();
    if (settings.disable_signins && user.role !== 'admin') {
      throw new ForbiddenError('El inicio de sesión de usuarios está temporalmente deshabilitado por mantenimiento.');
    }

    let publicProfile = await MongoMemberRepository.findById(user.id);
    if (!publicProfile) {
      const rawProfile = await MongoMemberRepository.findRawById(user.id).catch(() => null);
      await MongoMemberRepository.createOrUpdate({
        id: user.id,
        username: user.username,
        name: rawProfile?.name || user.username,
        role: user.role,
        status: 'active',
        terms_accepted: Boolean(user.terms_accepted),
        terms_accepted_at: user.terms_accepted_at || null,
        badges: rawProfile?.badges || [],
        invited_by_username: user.invited_by_username || null,
      });
      publicProfile = await MongoMemberRepository.findById(user.id);
    }

    const sessionId = uuidv7();
    const tokenPayload = {
      id: user.id,
      username: user.username,
      name: publicProfile?.name || user.username,
      email: user.email,
      role: user.role,
      sessionId,
    };

    const accessToken = TokenService.generateAccessToken(tokenPayload);
    const refreshToken = TokenService.generateRefreshToken(tokenPayload);

    await PostgresSessionRepository.create({
      id: sessionId,
      user_id: user.id,
      ip,
      platform: platform || 'Web',
      token: refreshToken,
    });

    BackgroundTaskDispatcher.dispatch(`trust-age-${user.id}`, async () => {
      await TrustScoreService.evaluateAccountAgeBonus(user.id);
    });

    return {
      accessToken,
      refreshToken,
      user: { ...tokenPayload, ...publicProfile },
    };
  }
}
