import { SigninInput } from '@oomfy/shared';
import { PostgresUserRepository } from '../../infrastructure/repositories/postgres/PostgresUserRepository.js';
import { PasswordHasher } from '../../infrastructure/adapters/PasswordHasher.js';
import { UnauthorizedError, ForbiddenError } from '../../errors/AppError.js';
import { SystemSettingsService } from '../admin/SystemSettingsService.js';
import { AuthSessionIssuer } from './AuthSessionIssuer.js';

const DUMMY_PASSWORD_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKxGhu5xJ9Q6S4Q7K6vT5u1p2B1R3yQ7rQ9y.';

export class SigninService {
  public static async execute(input: SigninInput, ip: string, platform?: string): Promise<{
    accessToken: string;
    refreshToken: string;
    user: Record<string, unknown>;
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

    return AuthSessionIssuer.issueSession({
      user,
      ip,
      platform,
      dispatchAgeBonus: true,
    });
  }
}
