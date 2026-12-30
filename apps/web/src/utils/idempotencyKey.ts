import { IDEMPOTENCY_HEADER, IDEMPOTENCY_KEY_MAX_LENGTH } from '@oomfy/shared';

function sanitizePrefix(prefix: string): string {
  return prefix.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 32);
}

function generateUuidLike(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function generateIdempotencyKey(prefix?: string): string {
  const token = generateUuidLike();
  const safePrefix = prefix ? sanitizePrefix(prefix) : '';
  const raw = safePrefix ? `${safePrefix}-${token}` : token;
  return raw.slice(0, IDEMPOTENCY_KEY_MAX_LENGTH);
}

export function withIdempotencyKey(key: string, options?: RequestInit): RequestInit {
  const existingHeaders = (options?.headers as Record<string, string> | undefined) ?? {};
  return {
    ...options,
    headers: {
      ...existingHeaders,
      [IDEMPOTENCY_HEADER]: key,
    },
  };
}
