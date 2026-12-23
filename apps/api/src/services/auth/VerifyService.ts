import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';
import { PostgresUserRepository } from '../../infrastructure/repositories/postgres/PostgresUserRepository.js';
import { TokenService } from '../../infrastructure/adapters/TokenService.js';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { BadRequestError } from '../../errors/AppError.js';
import { TrustScoreService } from '../security/TrustScoreService.js';
import { AuthSessionIssuer } from './AuthSessionIssuer.js';

export class VerifyService {
  public static async execute(token: string, ip: string, platform: string): Promise<{
    accessToken: string;
    refreshToken: string;
    user: Record<string, unknown>;
  }> {
    const tokenHash = TokenService.hashToken(token);
    const pool = PostgresPool.getInstance();
    const { rows } = await pool.query(
      `UPDATE verification_token
       SET used_at = NOW()
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
       RETURNING user_id`,
      [tokenHash]
    );

    if (rows.length === 0) {
      throw new BadRequestError('Token de verificación inválido, ya utilizado o expirado.');
    }

    const user = await PostgresUserRepository.findById(rows[0].user_id);
    if (!user || user.status !== 'pending') {
      throw new BadRequestError('La cuenta ya fue verificada o no puede activarse.');
    }

    await PostgresUserRepository.activateUser(user.id);
    BackgroundTaskDispatcher.dispatch(`trust-verify-${user.id}`, async () => {
      await TrustScoreService.recordEmailVerified(user.id);
    });

    return AuthSessionIssuer.issueSession({
      user: { ...user, status: 'active' },
      ip,
      platform,
      alwaysSyncProfile: true,
    });
  }
}
