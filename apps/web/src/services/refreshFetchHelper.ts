import { AUTH_ERROR_CODES } from '@oomfy/shared';
import { safeLocalGet, safeLocalRemove, safeLocalSet } from '../utils/safeStorage.js';
import { getAccessToken, setAccessToken } from './sessionTokenMemory.js';
import { clearBackupRefreshToken, readBackupRefreshToken, writeBackupRefreshToken } from './sessionStorageBackup.js';
import { AuthBroadcastBus, detectClientDisplayMode, isAccessTokenExpiringSoon } from './sessionSync.js';

export type RefreshStatus = 'ok' | 'revoked' | 'guest' | 'transient';

const RETRY_DELAYS_MS = [800, 2000];
const TRANSIENT_HTTP = new Set([408, 425, 429, 500, 502, 503, 504, 520, 522, 524]);

function waitMs(ms: number): Promise<void> {
  if (import.meta.env.MODE === 'test' || ms <= 0) return Promise.resolve();
  return new Promise((r) => setTimeout(r, ms));
}

async function resolveStoredRefresh(): Promise<string | null> {
  const fromLocal = safeLocalGet('oomfy_refresh_token');
  if (fromLocal) return fromLocal;
  const fromBackup = await readBackupRefreshToken();
  if (fromBackup) safeLocalSet('oomfy_refresh_token', fromBackup);
  return fromBackup;
}

async function singleRefreshAttempt(baseUrl: string, storedRefresh: string | null): Promise<{
  outcome: 'ok' | 'retry' | 'revoked' | 'guest' | 'transient';
  accessToken?: string;
}> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => { controller?.abort(); resolve(null); }, 15_000);
  });
  try {
    const res = await Promise.race([
      fetch(`${baseUrl}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        ...(controller ? { signal: controller.signal } : {}),
        headers: {
          'X-Oomfy-Client-Mode': detectClientDisplayMode(),
          ...(storedRefresh ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(storedRefresh ? { body: JSON.stringify({ refreshToken: storedRefresh }) } : {}),
      }),
      timeout,
    ]);
    if (!res) return { outcome: 'retry' };
    const ct = String(res.headers?.get?.('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || TRANSIENT_HTTP.has(res.status)) return { outcome: 'retry' };

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const code = data?.code as string | undefined;
      if (code === AUTH_ERROR_CODES.ACCOUNT_SUSPENDED || code === AUTH_ERROR_CODES.SESSION_REVOKED) return { outcome: 'revoked' };
      if (code === AUTH_ERROR_CODES.REFRESH_TOKEN_MISSING) return { outcome: storedRefresh ? 'revoked' : 'guest' };
      if (res.status === 401 && data) return { outcome: storedRefresh || getAccessToken() ? 'revoked' : 'guest' };
      return { outcome: 'transient' };
    }
    if (data?.success && data.accessToken) {
      setAccessToken(data.accessToken);
      if (data.refreshToken) {
        safeLocalSet('oomfy_refresh_token', data.refreshToken);
        await writeBackupRefreshToken(data.refreshToken);
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('auth:token-refreshed', { detail: { accessToken: data.accessToken, refreshToken: data.refreshToken } }));
      }
      AuthBroadcastBus.notifyRefreshed(data.accessToken, data.refreshToken);
      return { outcome: 'ok', accessToken: data.accessToken as string };
    }
    return { outcome: 'transient' };
  } catch {
    return { outcome: 'retry' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function performResilientRefresh(
  baseUrl: string,
  prevAccessToken: string | null
): Promise<{ accessToken: string | null; status: RefreshStatus }> {
  const current = getAccessToken();
  if (current && current !== prevAccessToken && !isAccessTokenExpiringSoon(current, 30_000)) {
    return { accessToken: current, status: 'ok' };
  }
  const storedRefresh = await resolveStoredRefresh();
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    const res = await singleRefreshAttempt(baseUrl, storedRefresh);
    if (res.outcome === 'ok' && res.accessToken) return { accessToken: res.accessToken, status: 'ok' };
    if (res.outcome === 'revoked') {
      safeLocalRemove('oomfy_refresh_token');
      await clearBackupRefreshToken();
      return { accessToken: null, status: 'revoked' };
    }
    if (res.outcome === 'guest') return { accessToken: null, status: 'guest' };
    if (res.outcome === 'transient') return { accessToken: null, status: 'transient' };
    if (attempt < RETRY_DELAYS_MS.length) await waitMs(RETRY_DELAYS_MS[attempt]);
  }
  return { accessToken: null, status: 'transient' };
}
