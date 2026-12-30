const TRANSIENT_STATUS_CODES = new Set([502, 503, 504]);
const RETRY_DELAY_MS = 300;

export function hasIdempotencyHeader(headers: Record<string, string>): boolean {
  return Object.keys(headers).some(
    (name) => name.toLowerCase() === 'idempotency-key' && Boolean(headers[name]?.trim())
  );
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  return (err as { name?: string }).name === 'AbortError';
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRetryDelayMs(): number {
  const mode = (import.meta as { env?: { MODE?: string } }).env?.MODE;
  return mode === 'test' ? 0 : RETRY_DELAY_MS;
}

export async function fetchWithIdempotentRetry(
  url: string,
  init: RequestInit,
  headers: Record<string, string>
): Promise<Response> {
  const requestInit: RequestInit = { ...init, headers };
  if (!hasIdempotencyHeader(headers)) {
    return fetch(url, requestInit);
  }

  const retryDelay = getRetryDelayMs();
  try {
    const res = await fetch(url, requestInit);
    if (!TRANSIENT_STATUS_CODES.has(res.status)) return res;
    await delay(retryDelay);
    return fetch(url, requestInit);
  } catch (err) {
    if (isAbortError(err) || !(err instanceof TypeError)) throw err;
    await delay(retryDelay);
    return fetch(url, requestInit);
  }
}
