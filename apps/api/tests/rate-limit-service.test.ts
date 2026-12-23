import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Redis } from '@upstash/redis';
import { SECURITY_ERROR_CODES } from '@oomfy/shared';
import { RedisRateLimitStore } from '../src/infrastructure/cache/RedisRateLimitStore.js';
import { RateLimitService } from '../src/services/security/RateLimitService.js';
import { AccountAgeService } from '../src/services/security/AccountAgeService.js';
import { createRateLimiter } from '../src/middlewares/RateLimiter.js';
import type { Request, Response, NextFunction } from 'express';

describe('RedisRateLimitStore, RateLimitService & AccountAgeService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    RedisRateLimitStore.clearMemoryForTests();
    RedisRateLimitStore.setClientForTests(null);
    AccountAgeService.clearCache();
  });

  afterEach(() => {
    RedisRateLimitStore.setClientForTests(undefined);
  });

  it('uses Redis sliding window pipeline and returns retryAfterSec when over limit', async () => {
    const mockPipeline = {
      zremrangebyscore: vi.fn().mockReturnThis(),
      zadd: vi.fn().mockReturnThis(),
      zcard: vi.fn().mockReturnThis(),
      pexpire: vi.fn().mockReturnThis(),
      zrange: vi.fn().mockReturnThis(),
      exec: vi.fn()
        .mockResolvedValueOnce([0, 1, 1, 1, []])
        .mockResolvedValueOnce([0, 1, 3, 1, ['m1', String(Date.now() - 10_000)]]),
    };
    const mockRedis = { pipeline: vi.fn(() => mockPipeline) } as unknown as Redis;
    RedisRateLimitStore.setClientForTests(mockRedis);

    const first = await RedisRateLimitStore.consume('rl:test:1', 2, 60_000);
    expect(first).toMatchObject({ allowed: true, backend: 'redis', remaining: 1 });

    const blocked = await RedisRateLimitStore.consume('rl:test:1', 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.backend).toBe('redis');
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
  });

  it('falls back safely to in-memory sliding window when Redis throws an error', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const brokenRedis = {
      pipeline: vi.fn(() => ({
        zremrangebyscore: vi.fn().mockReturnThis(),
        zadd: vi.fn().mockReturnThis(),
        zcard: vi.fn().mockReturnThis(),
        pexpire: vi.fn().mockReturnThis(),
        zrange: vi.fn().mockReturnThis(),
        exec: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
      })),
    } as unknown as Redis;
    RedisRateLimitStore.setClientForTests(brokenRedis);

    const res = await RedisRateLimitStore.consume('rl:failover:ip:1', 2, 60_000);
    expect(res.allowed).toBe(true);
    expect(res.backend).toBe('memory');
    expect(warnSpy).toHaveBeenCalled();
  });

  it('applies 0.3x multiplier for accounts younger than 48h and blocks external links', async () => {
    vi.spyOn(AccountAgeService, 'isNewAccount').mockResolvedValue(true);

    const effectivePost = await RateLimitService.computeEffectiveLimit(
      { windowMs: 3_600_000, max: 10, prefix: 'pub-post', keyBy: 'both', applyNewAccountMultiplier: true },
      { id: 'new-user-1', role: 'member' }
    );
    expect(effectivePost).toBe(3);

    await expect(
      AccountAgeService.assertNoExternalUrlsIfNewAccount('new-user-1', 'member', 'mira https://spam.example.com', true)
    ).rejects.toMatchObject({
      statusCode: 403,
      code: SECURITY_ERROR_CODES.NEW_ACCOUNT_EXTERNAL_LINKS_BLOCKED,
    });

    await expect(
      AccountAgeService.assertNoExternalUrlsIfNewAccount('new-user-1', 'member', 'mira https://oomfy.online/u/test', true)
    ).resolves.toBeUndefined();
  });

  it('returns 429 with Retry-After and RATE_LIMIT_EXCEEDED code via middleware', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1, prefix: 'mw-test', keyBy: 'ip', enforceInTest: true });
    const req = { ip: '198.51.100.77', headers: {}, socket: {} } as unknown as Request;
    const res = {
      setHeader: vi.fn(),
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;

    limiter(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);

    limiter(req, res, next);
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: SECURITY_ERROR_CODES.RATE_LIMIT_EXCEEDED })
    );
  });
});
