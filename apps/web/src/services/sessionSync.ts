const CHANNEL_NAME = 'oomfy_auth_sync';
const STORAGE_PING_KEY = 'oomfy_auth_sync_ping';

export type AuthSyncEvent =
  | { type: 'TOKEN_REFRESHED'; accessToken: string; refreshToken?: string; ts?: number }
  | { type: 'SIGNED_OUT'; ts?: number };

export function decodeJwtExpMs(token: string | null): number | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const json = atob(b64 + pad);
    const parsed = JSON.parse(json) as { exp?: unknown };
    return typeof parsed.exp === 'number' ? parsed.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isAccessTokenExpiringSoon(token: string | null, bufferMs = 120_000): boolean {
  const expMs = decodeJwtExpMs(token);
  if (expMs === null) return false;
  return Date.now() + bufferMs >= expMs;
}

export function detectClientDisplayMode(): 'standalone' | 'browser' {
  if (typeof window === 'undefined') return 'browser';
  try {
    if ((navigator as { standalone?: boolean })?.standalone) return 'standalone';
    if (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) {
      return 'standalone';
    }
  } catch {}
  return 'browser';
}

export async function withCrossTabRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  try {
    const locks = typeof navigator !== 'undefined' ? (navigator as { locks?: LockManager }).locks : undefined;
    if (locks && typeof locks.request === 'function') {
      return await locks.request('oomfy_auth_refresh', fn);
    }
  } catch {}
  return fn();
}

export class AuthBroadcastBus {
  private static channel: BroadcastChannel | null = null;
  private static getChannel(): BroadcastChannel | null {
    if (typeof BroadcastChannel === 'undefined') return null;
    if (!this.channel) {
      try { this.channel = new BroadcastChannel(CHANNEL_NAME); } catch { return null; }
    }
    return this.channel;
  }

  public static emit(event: AuthSyncEvent): void {
    const payload = { ...event, ts: Date.now() };
    try { this.getChannel()?.postMessage(payload); } catch {}
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_PING_KEY, JSON.stringify(payload));
        window.localStorage.removeItem(STORAGE_PING_KEY);
      }
    } catch {}
  }

  public static notifyRefreshed(accessToken: string, refreshToken?: string): void {
    this.emit({ type: 'TOKEN_REFRESHED', accessToken, refreshToken });
  }

  public static notifySignedOut(): void {
    this.emit({ type: 'SIGNED_OUT' });
  }

  public static subscribe(handler: (event: AuthSyncEvent) => void): () => void {
    const ch = this.getChannel();
    const onMessage = (ev: MessageEvent) => {
      if (ev.data && typeof ev.data.type === 'string') handler(ev.data as AuthSyncEvent);
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== STORAGE_PING_KEY || !ev.newValue) return;
      try {
        const parsed = JSON.parse(ev.newValue) as AuthSyncEvent;
        if (parsed && typeof parsed.type === 'string') handler(parsed);
      } catch {}
    };
    ch?.addEventListener('message', onMessage);
    if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
    return () => {
      ch?.removeEventListener('message', onMessage);
      if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
    };
  }
}
