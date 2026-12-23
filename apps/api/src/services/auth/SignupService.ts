import { v7 as uuidv7 } from 'uuid';
import { SignupInput, SECURITY_ERROR_CODES } from '@oomfy/shared';
import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';
import { PostgresUserRepository } from '../../infrastructure/repositories/postgres/PostgresUserRepository.js';
import { PostgresInviteCodeRepository } from '../../infrastructure/repositories/postgres/PostgresInviteCodeRepository.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { PasswordHasher } from '../../infrastructure/adapters/PasswordHasher.js';
import { TokenService } from '../../infrastructure/adapters/TokenService.js';
import { ResendMailerAdapter } from '../../infrastructure/adapters/ResendMailerAdapter.js';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { Environment } from '../../config/Environment.js';
import { escapeHtml } from '../../utils/HtmlEscapeHelper.js';
import { BadRequestError, ConflictError, ForbiddenError } from '../../errors/AppError.js';
import { SystemSettingsService } from '../admin/SystemSettingsService.js';
import { DisposableEmailGuard } from '../security/DisposableEmailGuard.js';

export class SignupService {
  public static async execute(input: SignupInput): Promise<{ message: string; userId: string }> {
    const settings = await SystemSettingsService.getSettings();
    if (settings.disable_signups) {
      throw new ForbiddenError('El registro de nuevos usuarios está deshabilitado temporalmente.');
    }

    const cleanUsername = input.username.trim().toLowerCase();
    const cleanEmail = input.email.trim().toLowerCase();
    if (DisposableEmailGuard.isDisposableEmail(cleanEmail)) {
      throw new BadRequestError('No se permiten correos electrónicos temporales o desechables.', SECURITY_ERROR_CODES.DISPOSABLE_EMAIL_BLOCKED);
    }
    const cleanName = input.name.trim();
    const rawInviteCode = input.invite_code?.trim().toUpperCase() || null;
    if (settings.invite_only_signups && !rawInviteCode) {
      throw new BadRequestError('Se requiere un código de invitación válido para registrarse.');
    }

    const userId = uuidv7();
    const passwordHash = await PasswordHasher.hash(input.password);
    const rawToken = TokenService.generateOpaqueToken();
    const tokenHash = TokenService.hashToken(rawToken);

    let createdUser;
    let invitedByUsername: string | null = null;
    try {
      const txResult = await PostgresPool.withTransaction(async (client) => {
        const dupUser = await client.query('SELECT 1 FROM members WHERE LOWER(username) = LOWER($1) LIMIT 1', [cleanUsername]);
        if (dupUser.rows.length > 0) throw new ConflictError('El nombre de usuario ya está en uso.');

        const dupEmail = await client.query('SELECT 1 FROM members WHERE LOWER(email) = LOWER($1) LIMIT 1', [cleanEmail]);
        if (dupEmail.rows.length > 0) throw new ConflictError('El correo electrónico ya está registrado.');

        let claimed: { id: string; code: string; created_by_id: string } | null = null;
        if (rawInviteCode) {
          claimed = await PostgresInviteCodeRepository.lockAvailableForClaim(rawInviteCode, client);
          if (!claimed) throw new BadRequestError('El código de invitación es inválido, ya fue utilizado o fue revocado.');
        }

        const user = await PostgresUserRepository.create({
          id: userId,
          username: cleanUsername,
          email: cleanEmail,
          passwordHash,
          acceptedTerms: true,
          invitedById: claimed?.created_by_id || null,
          inviteCodeUsed: claimed?.code || null,
        }, client);

        if (claimed) {
          await PostgresInviteCodeRepository.markUsed(claimed.id, userId, client);
          const invRes = await client.query('SELECT username FROM members WHERE id = $1 LIMIT 1', [claimed.created_by_id]);
          invitedByUsername = invRes.rows[0]?.username || null;
        }

        await client.query(
          `INSERT INTO verification_token (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, NOW() + INTERVAL '24 hours')`,
          [uuidv7(), user.id, tokenHash]
        );
        return user;
      }, 'SERIALIZABLE');
      createdUser = txResult;
    } catch (err: any) {
      if (err?.code === '23505') throw new ConflictError('El nombre de usuario o correo electrónico ya está en uso.');
      if (err?.code === '40001') throw new ConflictError('Conflicto de concurrencia en el registro. Intenta nuevamente.');
      throw err;
    }

    await MongoMemberRepository.createOrUpdate({
      id: createdUser.id,
      username: cleanUsername,
      name: cleanName,
      role: 'member',
      status: 'pending',
      terms_accepted: true,
      terms_accepted_at: createdUser.terms_accepted_at || null,
      badges: [],
      invited_by_username: invitedByUsername,
    });

    const verifyUrl = `${Environment.FRONTEND_URL}/verify?token=${rawToken}`;
    const safeName = escapeHtml(cleanName);
    BackgroundTaskDispatcher.dispatch(`signup-verify-${createdUser.id}`, async () => {
      await ResendMailerAdapter.send({
        to: createdUser.email,
        subject: 'Verifica tu cuenta en Oomfy',
        html: `<div style="font-family: monospace; background: #141414; color: #fff; padding: 20px; border: 2px solid #00dc65;"><h1 style="color: #00dc65;">¡Bienvenido a Oomfy, ${safeName}!</h1><p>Haz clic en el siguiente botón para activar tu cuenta (válido por 24 horas):</p><a href="${verifyUrl}" style="display: inline-block; padding: 12px 24px; background: #00dc65; color: #000; text-decoration: none; font-weight: bold;">ACTIVAR CUENTA</a></div>`,
      });
    });

    return {
      message: 'Cuenta creada con éxito. Revisa tu correo electrónico para activarla.',
      userId: createdUser.id,
    };
  }
}
