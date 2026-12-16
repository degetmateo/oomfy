import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AUTH_ERROR_CODES } from '@oomfy/shared';
import { TokenRefreshService } from '../src/services/auth/TokenRefreshService.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { PostgresPool } from '../src/infrastructure/database/postgres/PostgresPool.js';
import { PostgresSessionRepository } from '../src/infrastructure/repositories/postgres/PostgresSessionRepository.js';
import { PostgresUserRepository } from '../src/infrastructure/repositories/postgres/PostgresUserRepository.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';

describe('TokenRefreshService (Persistent Non-Destructive Sessions)', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('issues refresh tokens without 30d JWT expiration', () => {
    const payload = { id: 'u-1', username: 'alice', email: 'a@oomfy.online', role: 'member' as const, sessionId: 'sess-1' };
    const refreshToken = TokenService.generateRefreshToken(payload);
    const decoded = TokenService.verifyRefreshToken(refreshToken) as any;
    expect(decoded.id).toBe('u-1');
    expect(decoded.exp).toBeUndefined();
  });

  it('rejects refresh with SESSION_REVOKED if session row was deleted from DB', async () => {
    const payload = { id: 'u-1', username: 'alice', email: 'a@oomfy.online', role: 'member' as const, sessionId: 'sess-1' };
    const refreshToken = TokenService.generateRefreshToken(payload);
    vi.spyOn(PostgresSessionRepository, 'findByToken').mockResolvedValue(null);

    await expect(TokenRefreshService.execute(refreshToken)).rejects.toMatchObject({
      statusCode: 401,
      code: AUTH_ERROR_CODES.SESSION_REVOKED,
    });
  });

  it('rejects suspended user with ACCOUNT_SUSPENDED and revokes session', async () => {
    const payload = { id: 'u-1', username: 'alice', email: 'a@oomfy.online', role: 'member' as const, sessionId: 'sess-susp' };
    const refreshToken = TokenService.generateRefreshToken(payload);
    vi.spyOn(PostgresSessionRepository, 'findByToken').mockResolvedValue({
      id: 'sess-susp', user_id: 'u-1', ip: '127.0.0.1', platform: 'Web', token: 'hashed', created_at: new Date().toISOString(),
    });
    vi.spyOn(PostgresUserRepository, 'findById').mockResolvedValue({
      id: 'u-1', username: 'alice', email: 'a@oomfy.online', role: 'member', status: 'suspended',
    } as any);
    const deleteSpy = vi.spyOn(PostgresSessionRepository, 'deleteById').mockResolvedValue(true);

    await expect(TokenRefreshService.execute(refreshToken)).rejects.toMatchObject({
      statusCode: 403,
      code: AUTH_ERROR_CODES.ACCOUNT_SUSPENDED,
    });
    expect(deleteSpy).toHaveBeenCalledWith('sess-susp', 'u-1');
  });

  it('keeps the same persistent refresh token across repeated refreshes and touches activity', async () => {
    const payload = { id: 'u-1', username: 'alice', email: 'a@oomfy.online', name: 'Alice', role: 'member' as const, sessionId: 'sess-1' };
    const stableRefresh = TokenService.generateRefreshToken(payload);

    vi.spyOn(PostgresSessionRepository, 'findByToken').mockResolvedValue({
      id: 'sess-1', user_id: 'u-1', token: 'hashed', ip: '127.0.0.1', platform: 'Web', created_at: new Date().toISOString(),
    });
    vi.spyOn(PostgresUserRepository, 'findById').mockResolvedValue({
      id: 'u-1', username: 'alice', email: 'alice@oomfy.online', role: 'member', status: 'active',
    } as any);
    vi.spyOn(MongoMemberRepository, 'findRawById').mockResolvedValue({
      id: 'u-1', username: 'alice', name: 'Alice Updated',
    } as any);
    const touchSpy = vi.spyOn(PostgresSessionRepository, 'touchActivity').mockResolvedValue();
    const deleteSpy = vi.spyOn(PostgresSessionRepository, 'deleteById').mockResolvedValue(true);

    const r1 = await TokenRefreshService.execute(stableRefresh, { ip: '198.51.100.1', platform: 'Android • Brave (PWA)' });
    const r2 = await TokenRefreshService.execute(stableRefresh, { ip: '198.51.100.1', platform: 'Android • Brave (PWA)' });

    expect(r1.accessToken).toBeTruthy();
    expect(r2.accessToken).toBeTruthy();
    expect(r1.refreshToken).toBe(stableRefresh);
    expect(r2.refreshToken).toBe(stableRefresh);
    expect(deleteSpy).not.toHaveBeenCalled();
    expect(touchSpy).toHaveBeenCalledWith('sess-1', '198.51.100.1', 'Android • Brave (PWA)');

    const decodedAccess = TokenService.verifyAccessToken(r1.accessToken);
    expect(decodedAccess.sessionId).toBe('sess-1');
    expect(decodedAccess.name).toBe('Alice Updated');
  });

  it('promotes legacy previous_token_hash transparently without deleting session', async () => {
    const payload = { id: 'u-1', username: 'alice', email: 'a@oomfy.online', role: 'member' as const, sessionId: 'sess-legacy' };
    const prevRefresh = TokenService.generateRefreshToken(payload);

    vi.spyOn(PostgresSessionRepository, 'findByToken').mockResolvedValue({
      id: 'sess-legacy', user_id: 'u-1', ip: '127.0.0.1', platform: 'Web', token: 'hashed-r2', previous_token_hash: 'hashed-r1',
      matchedPrevious: true, created_at: new Date().toISOString(),
    });
    vi.spyOn(PostgresUserRepository, 'findById').mockResolvedValue({
      id: 'u-1', username: 'alice', email: 'a@oomfy.online', role: 'member', status: 'active',
    } as any);
    vi.spyOn(MongoMemberRepository, 'findRawById').mockResolvedValue({
      id: 'u-1', username: 'alice', name: 'Alice',
    } as any);
    const promoteSpy = vi.spyOn(PostgresSessionRepository, 'promoteToken').mockResolvedValue();
    const touchSpy = vi.spyOn(PostgresSessionRepository, 'touchActivity').mockResolvedValue();
    const deleteSpy = vi.spyOn(PostgresSessionRepository, 'deleteById').mockResolvedValue(true);

    const res = await TokenRefreshService.execute(prevRefresh);
    expect(res.accessToken).toBeTruthy();
    expect(res.refreshToken).toBe(prevRefresh);
    expect(promoteSpy).toHaveBeenCalledWith('sess-legacy', prevRefresh);
    expect(touchSpy).toHaveBeenCalled();
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('queries sessions without 30-day cutoff in PostgresSessionRepository', async () => {
    const queryMock = vi.fn().mockResolvedValue({
      rows: [{ id: 's1', user_id: 'u1', token: 'new-hash', previous_token_hash: TokenService.hashToken('prev-tok') }],
    });
    vi.spyOn(PostgresPool, 'getInstance').mockReturnValue({ query: queryMock } as any);

    const found = await PostgresSessionRepository.findByToken('prev-tok');
    expect(found?.matchedPrevious).toBe(true);
    expect(queryMock.mock.calls[0][0]).not.toContain('30 days');

    await PostgresSessionRepository.listByUser('u1');
    expect(queryMock.mock.calls[1][0]).toContain('last_active_at');
    expect(queryMock.mock.calls[1][0]).not.toContain('30 days');
  });

  it('executeAny falls through stale candidates without deleting session, and aborts on ACCOUNT_SUSPENDED', async () => {
    const execSpy = vi.spyOn(TokenRefreshService, 'execute')
      .mockRejectedValueOnce(Object.assign(new Error('Sesión cerrada'), { code: AUTH_ERROR_CODES.SESSION_REVOKED }))
      .mockResolvedValueOnce({ accessToken: 'acc-ok', refreshToken: 'ref-ok' });

    const ok = await TokenRefreshService.executeAny(['stale', 'valid']);
    expect(ok).toEqual({ accessToken: 'acc-ok', refreshToken: 'ref-ok' });
    expect(execSpy).toHaveBeenCalledTimes(2);

    execSpy.mockRejectedValueOnce(Object.assign(new Error('Suspendida'), { code: AUTH_ERROR_CODES.ACCOUNT_SUSPENDED }));
    await expect(TokenRefreshService.executeAny(['susp', 'valid'])).rejects.toMatchObject({
      code: AUTH_ERROR_CODES.ACCOUNT_SUSPENDED,
    });
  });

  it('throws REFRESH_TOKEN_MISSING when executeAny receives no candidates', async () => {
    await expect(TokenRefreshService.executeAny([])).rejects.toMatchObject({
      statusCode: 401,
      code: AUTH_ERROR_CODES.REFRESH_TOKEN_MISSING,
    });
  });
});
