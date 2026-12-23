import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { SECURITY_ERROR_CODES } from '@oomfy/shared';
import { Environment } from '../src/config/Environment.js';
import { TurnstileService } from '../src/services/security/TurnstileService.js';
import { DisposableEmailGuard } from '../src/services/security/DisposableEmailGuard.js';
import { SigninAttemptTracker } from '../src/services/security/SigninAttemptTracker.js';
import { HoneypotGuard } from '../src/middlewares/HoneypotGuard.js';
import { TurnstileGuard } from '../src/middlewares/TurnstileGuard.js';

function createMockRes() {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    setHeader: vi.fn(),
  };
  return res as unknown as Response & { status: ReturnType<typeof vi.fn>; json: ReturnType<typeof vi.fn> };
}

describe('TurnstileService, HoneypotGuard, DisposableEmailGuard & TurnstileGuard', () => {
  const origSecret = Environment.TURNSTILE_SECRET_KEY;

  beforeEach(() => {
    vi.restoreAllMocks();
    SigninAttemptTracker.clearMemoryForTests();
    SigninAttemptTracker.setClientForTests(null);
    (Environment as { TURNSTILE_SECRET_KEY: string }).TURNSTILE_SECRET_KEY = 'test-secret-key';
  });

  afterEach(() => {
    (Environment as { TURNSTILE_SECRET_KEY: string }).TURNSTILE_SECRET_KEY = origSecret;
    SigninAttemptTracker.setClientForTests(undefined);
  });

  it('validates Turnstile token successfully when Cloudflare returns success: true', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    } as globalThis.Response);

    const result = await TurnstileService.verifyToken('valid-token', '203.0.113.10');
    expect(result).toEqual({ success: true, errorCodes: [] });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('fails Turnstile validation on Cloudflare rejection, empty token, and network timeout', async () => {
    expect(await TurnstileService.verifyToken('   ')).toEqual({
      success: false,
      errorCodes: ['missing-input-response'],
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: false, 'error-codes': ['invalid-input-response'] }),
    } as globalThis.Response);
    expect(await TurnstileService.verifyToken('bad-token')).toEqual({
      success: false,
      errorCodes: ['invalid-input-response'],
    });

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('timeout'));
    expect(await TurnstileService.verifyToken('slow-token')).toEqual({
      success: false,
      errorCodes: ['network-or-timeout-error'],
    });
  });

  it('blocks honeypot submissions generically without revealing field name and allows clean requests', () => {
    const blockedRes = createMockRes();
    const blockedNext = vi.fn() as unknown as NextFunction;
    HoneypotGuard.rejectIfTriggered(
      { body: { website_url: 'https://spam.example' }, headers: {}, ip: '198.51.100.1' } as unknown as Request,
      blockedRes,
      blockedNext
    );
    expect(blockedNext).not.toHaveBeenCalled();
    expect(blockedRes.status).toHaveBeenCalledWith(400);
    expect(blockedRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, statusCode: 400 })
    );
    const payload = JSON.stringify(blockedRes.json.mock.calls[0]?.[0] || {});
    expect(payload.toLowerCase()).not.toContain('honeypot');
    expect(payload.toLowerCase()).not.toContain('website_url');

    const cleanBody: Record<string, unknown> = { email: 'ok@example.com', hp_field: '   ' };
    const cleanNext = vi.fn() as unknown as NextFunction;
    HoneypotGuard.rejectIfTriggered(
      { body: cleanBody, headers: {}, ip: '198.51.100.1' } as unknown as Request,
      createMockRes(),
      cleanNext
    );
    expect(cleanNext).toHaveBeenCalledTimes(1);
    expect('hp_field' in cleanBody).toBe(false);
  });

  it('detects disposable and subdomain disposable emails while allowing normal domains', () => {
    expect(DisposableEmailGuard.isDisposableEmail('bot@mailinator.com')).toBe(true);
    expect(DisposableEmailGuard.isDisposableEmail('bot@sub.yopmail.com')).toBe(true);
    expect(DisposableEmailGuard.isDisposableEmail('user@gmail.com')).toBe(false);
    expect(DisposableEmailGuard.isDisposableEmail('user@oomfy.online')).toBe(false);
  });

  it('enforces Turnstile in always mode and after 2 failed signin attempts in after_failures mode', async () => {
    const alwaysGuard = TurnstileGuard.requireTurnstile({ mode: 'always', enforceInTest: true });
    const res1 = createMockRes();
    const next1 = vi.fn() as unknown as NextFunction;
    alwaysGuard({ body: {}, headers: {}, ip: '203.0.113.5' } as unknown as Request, res1, next1);
    await vi.waitFor(() => expect(res1.status).toHaveBeenCalledWith(403));
    expect(res1.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: SECURITY_ERROR_CODES.REQUIRE_TURNSTILE })
    );

    const loginGuard = TurnstileGuard.requireTurnstile({ mode: 'after_failures', failureThreshold: 2, enforceInTest: true });
    const okNext = vi.fn() as unknown as NextFunction;
    loginGuard({ body: { username: 'alice' }, headers: {}, ip: '203.0.113.9' } as unknown as Request, createMockRes(), okNext);
    await vi.waitFor(() => expect(okNext).toHaveBeenCalledTimes(1));

    await SigninAttemptTracker.recordFailure('203.0.113.9', 'alice');
    await SigninAttemptTracker.recordFailure('203.0.113.9', 'alice');

    const res2 = createMockRes();
    loginGuard({ body: { username: 'alice' }, headers: {}, ip: '203.0.113.9' } as unknown as Request, res2, vi.fn() as unknown as NextFunction);
    await vi.waitFor(() => expect(res2.status).toHaveBeenCalledWith(403));
    expect(res2.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: SECURITY_ERROR_CODES.REQUIRE_TURNSTILE })
    );
  });
});
