import { AUTH_ERROR_CODES } from '@oomfy/shared';
import { TokenService } from '../../infrastructure/adapters/TokenService.js';
import { PostgresUserRepository } from '../../infrastructure/repositories/postgres/PostgresUserRepository.js';
import { PostgresSessionRepository } from '../../infrastructure/repositories/postgres/PostgresSessionRepository.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { ForbiddenError, UnauthorizedError } from '../../errors/AppError.js';
import { AuthSessionValidator } from './AuthSessionValidator.js';
import { SocketGateway } from '../../socket/SocketGateway.js';

export interface RefreshActivityMeta {
  ip?: string;
  platform?: string;
}

export class TokenRefreshService {
  public static async executeAny(candidates: string[], meta?: RefreshActivityMeta): Promise<{ accessToken: string; refreshToken: string }> {
    if (candidates.length === 0) {
      throw new UnauthorizedError('Token de actualización requerido.', AUTH_ERROR_CODES.REFRESH_TOKEN_MISSING);
    }
    let lastErr: unknown;
    for (const candidate of candidates) {
      try {
        return await this.execute(candidate, meta);
      } catch (err) {
        lastErr = err;
        if ((err as { code?: string })?.code === AUTH_ERROR_CODES.ACCOUNT_SUSPENDED) throw err;
      }
    }
    throw lastErr;
  }

  public static async execute(refreshToken: string, meta?: RefreshActivityMeta): Promise<{ accessToken: string; refreshToken: string }> {
    if (!refreshToken) {
      throw new UnauthorizedError('Token de actualización requerido.', AUTH_ERROR_CODES.REFRESH_TOKEN_MISSING);
    }

    const payload = TokenService.verifyRefreshToken(refreshToken);
    const session = await PostgresSessionRepository.findByToken(refreshToken);

    if (!session) {
      throw new UnauthorizedError('La sesión ha sido cerrada o ya no es válida.', AUTH_ERROR_CODES.SESSION_REVOKED);
    }

    const user = await PostgresUserRepository.findById(session.user_id || payload.id);
    if (!user || user.status !== 'active') {
      const isSuspended = user?.status === 'suspended';
      if (isSuspended) AuthSessionValidator.suspendUser(user.id);
      AuthSessionValidator.revokeSession(session.id);
      SocketGateway.disconnectSession(session.id);
      await PostgresSessionRepository.deleteById(session.id, session.user_id).catch(() => {});
      if (isSuspended) {
        throw new ForbiddenError('Esta cuenta ha sido suspendida por incumplimiento de términos.', AUTH_ERROR_CODES.ACCOUNT_SUSPENDED);
      }
      throw new UnauthorizedError('Sesión expirada o usuario no válido.', AUTH_ERROR_CODES.SESSION_REVOKED);
    }

    if (session.matchedPrevious) {
      await PostgresSessionRepository.promoteToken(session.id, refreshToken).catch(() => {});
    }
    await PostgresSessionRepository.touchActivity(session.id, meta?.ip, meta?.platform).catch(() => {});

    const sessionAuthTimeMs = session.auth_time ? new Date(session.auth_time).getTime() : NaN;
    const preservedAuthTime = Number.isFinite(sessionAuthTimeMs)
      ? Math.floor(sessionAuthTimeMs / 1000)
      : payload.authTime;

    const mongoProfile = await MongoMemberRepository.findRawById(user.id).catch(() => null);
    const tokenPayload = {
      id: user.id,
      username: user.username,
      name: mongoProfile?.name || payload.name || user.username,
      email: user.email,
      role: user.role,
      sessionId: session.id,
      ...(preservedAuthTime !== undefined ? { authTime: preservedAuthTime } : {}),
    };

    const newAccessToken = TokenService.generateAccessToken(tokenPayload);
    return { accessToken: newAccessToken, refreshToken };
  }
}
