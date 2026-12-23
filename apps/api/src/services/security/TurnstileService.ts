import { Environment } from '../../config/Environment.js';

export interface TurnstileVerificationResult {
  success: boolean;
  errorCodes: string[];
}

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const VERIFY_TIMEOUT_MS = 5000;

export async function verifyTurnstileToken(
  token: string,
  remoteIp?: string
): Promise<TurnstileVerificationResult> {
  const trimmed = typeof token === 'string' ? token.trim() : '';
  if (!trimmed) {
    return { success: false, errorCodes: ['missing-input-response'] };
  }

  const secret = Environment.TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (Environment.isProduction()) {
      console.error(JSON.stringify({ level: 'error', event: 'turnstile_missing_secret' }));
      return { success: false, errorCodes: ['missing-input-secret'] };
    }
    console.warn(JSON.stringify({ level: 'warn', event: 'turnstile_secret_not_configured_dev_skip' }));
    return { success: true, errorCodes: [] };
  }

  const body = new URLSearchParams({
    secret,
    response: trimmed,
    ...(remoteIp ? { remoteip: remoteIp } : {}),
  });

  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });

    if (!res.ok) {
      console.warn(JSON.stringify({ level: 'warn', event: 'turnstile_http_error', status: res.status }));
      return { success: false, errorCodes: [`http-${res.status}`] };
    }

    const data = (await res.json().catch(() => null)) as { success?: unknown; 'error-codes'?: unknown } | null;
    if (!data || data.success !== true) {
      const codes = Array.isArray(data?.['error-codes'])
        ? data['error-codes'].filter((c): c is string => typeof c === 'string')
        : ['invalid-input-response'];
      return { success: false, errorCodes: codes };
    }

    return { success: true, errorCodes: [] };
  } catch (err: unknown) {
    const reason = err instanceof Error ? err.message : 'unknown';
    console.warn(JSON.stringify({ level: 'warn', event: 'turnstile_network_error', reason }));
    return { success: false, errorCodes: ['network-or-timeout-error'] };
  }
}

export class TurnstileService {
  public static verifyToken = verifyTurnstileToken;
}
