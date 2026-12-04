import { v7 as uuidv7 } from 'uuid';
import { SignupInput } from '@oomfy/shared';
import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';
import { PostgresUserRepository } from '../../infrastructure/repositories/postgres/PostgresUserRepository.js';
import { MongoInviteCodeRepository } from '../../infrastructure/repositories/mongo/MongoInviteCodeRepository.js';
import { PasswordHasher } from '../../infrastructure/adapters/PasswordHasher.js';
import { TokenService } from '../../infrastructure/adapters/TokenService.js';
import { ResendMailerAdapter } from '../../infrastructure/adapters/ResendMailerAdapter.js';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { Environment } from '../../config/Environment.js';
import { escapeHtml } from '../../utils/HtmlEscapeHelper.js';
import { BadRequestError, ConflictError, ForbiddenError } from '../../errors/AppError.js';
import { SystemSettingsService } from '../admin/SystemSettingsService.js';

export class SignupService {
  public static async execute(input: SignupInput): Promise<{ message: string; userId: string }> {
    const settings = await SystemSettingsService.getSettings();
    if (settings.disable_signups) {
      throw new ForbiddenError('El registro de nuevos usuarios está deshabilitado temporalmente.');
    }

    const cleanUsername = input.username.trim().toLowerCase();
    const cleanEmail = input.email.trim().toLowerCase();

    if (await PostgresUserRepository.findByUsernameOrEmail(cleanUsername)) {
      throw new ConflictError('El nombre de usuario ya está en uso.');
    }
    if (await PostgresUserRepository.findByUsernameOrEmail(cleanEmail)) {
      throw new ConflictError('El correo electrónico ya está registrado.');
    }

    const rawInviteCode = input.invite_code?.trim().toUpperCase() || null;
    if (settings.invite_only_signups && !rawInviteCode) {
      throw new BadRequestError('Se requiere un código de invitación válido para registrarse.');
    }

    const userId = uuidv7();
    let claimedInvite: { code: string; created_by_id: string } | null = null;
    if (rawInviteCode) {
      const claimed = await MongoInviteCodeRepository.claimAtomically(rawInviteCode, userId, cleanUsername);
      if (!claimed) {
        throw new BadRequestError('El código de invitación es inválido, ya fue utilizado o fue revocado.');
      }
      claimedInvite = { code: claimed.code, created_by_id: claimed.created_by_id };
    }

    let user;
    try {
      const passwordHash = await PasswordHasher.hash(input.password);
      user = await PostgresUserRepository.create({
        id: userId,
        username: cleanUsername,
        name: input.name.trim(),
        email: cleanEmail,
        passwordHash,
        acceptedTerms: true,
        invitedById: claimedInvite?.created_by_id || null,
        inviteCodeUsed: claimedInvite?.code || null,
      });
    } catch (err) {
      if (claimedInvite) {
        await MongoInviteCodeRepository.releaseClaim(claimedInvite.code, userId).catch(() => {});
      }
      throw err;
    }

    const rawToken = TokenService.generateOpaqueToken();
    const tokenHash = TokenService.hashToken(rawToken);
    await PostgresPool.getInstance().query(
      `INSERT INTO verification_token (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, NOW() + INTERVAL '24 hours')`,
      [uuidv7(), user.id, tokenHash]
    );

    const verifyUrl = `${Environment.FRONTEND_URL}/verify?token=${rawToken}`;
    const safeName = escapeHtml(user.name);
    BackgroundTaskDispatcher.dispatch(`signup-verify-${user.id}`, async () => {
      await ResendMailerAdapter.send({
        to: user.email,
        subject: 'Verifica tu cuenta en Oomfy',
        html: `<div style="font-family: monospace; background: #141414; color: #fff; padding: 20px; border: 2px solid #00dc65;"><h1 style="color: #00dc65;">¡Bienvenido a Oomfy, ${safeName}!</h1><p>Haz clic en el siguiente botón para activar tu cuenta (válido por 24 horas):</p><a href="${verifyUrl}" style="display: inline-block; padding: 12px 24px; background: #00dc65; color: #000; text-decoration: none; font-weight: bold;">ACTIVAR CUENTA</a></div>`,
      });
    });

    return {
      message: 'Cuenta creada con éxito. Revisa tu correo electrónico para activarla.',
      userId: user.id,
    };
  }
}
