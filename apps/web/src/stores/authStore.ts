import { create } from 'zustand';
import { PublicUser } from '@oomfy/shared';
import { PushNotificationService } from '../services/PushNotificationService.js';
import { ApiClient } from '../services/api.js';
import { SocketClient } from '../services/socket.js';
import { setAccessToken } from '../services/sessionTokenMemory.js';
import { clearBackupRefreshToken, requestPersistentStorageOnce, writeBackupRefreshToken } from '../services/sessionStorageBackup.js';
import { AuthBroadcastBus } from '../services/sessionSync.js';
import { RouteScrollStore } from './routeScrollStore.js';
import { useEntityRegistryStore } from './entityRegistryStore.js';
import { userIdentityMap } from '../models/UserIdentityMap.js';
import { safeLocalGet, safeLocalRemove, safeLocalSet } from '../utils/safeStorage.js';

interface AuthState {
  user: PublicUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setAuth: (user: PublicUser, token: string, refreshToken?: string) => void;
  setToken: (token: string, refreshToken?: string) => void;
  setUser: (user: PublicUser) => void;
  logout: (notifyServer?: unknown) => void;
  setLoading: (loading: boolean) => void;
}

safeLocalRemove('oomfy_token');

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  isAuthenticated: false,
  isLoading: true,

  setAuth: (user, token, refreshToken) => {
    setAccessToken(token);
    if (refreshToken) {
      safeLocalSet('oomfy_refresh_token', refreshToken);
      void writeBackupRefreshToken(refreshToken);
    }
    requestPersistentStorageOnce();
    safeLocalSet('oomfy_cached_user', JSON.stringify(user));
    userIdentityMap.ingest([user], Date.now());
    set({ user, token, isAuthenticated: true, isLoading: false });
  },

  setToken: (token, refreshToken) => {
    setAccessToken(token);
    if (refreshToken) {
      safeLocalSet('oomfy_refresh_token', refreshToken);
      void writeBackupRefreshToken(refreshToken);
    }
    requestPersistentStorageOnce();
    set({ token, isAuthenticated: true });
  },

  setUser: (user) => {
    safeLocalSet('oomfy_cached_user', JSON.stringify(user));
    userIdentityMap.ingest([user], Date.now());
    set({ user, isAuthenticated: true, isLoading: false });
  },

  logout: (notifyServer = true) => {
    const rt = safeLocalGet('oomfy_refresh_token');
    safeLocalRemove('oomfy_token');
    safeLocalRemove('oomfy_refresh_token');
    safeLocalRemove('oomfy_cached_user');
    void clearBackupRefreshToken();
    setAccessToken(null);
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('oomfy:clear-local-cache'));
    if (notifyServer !== false) {
      PushNotificationService.unsubscribe().catch(() => {});
      ApiClient.post('/auth/logout', rt ? { refreshToken: rt } : {}).catch(() => {});
      AuthBroadcastBus.notifySignedOut();
    }
    SocketClient.disconnect();
    RouteScrollStore.clear();
    useEntityRegistryStore.getState().clearRegistry();
    set({ user: null, token: null, isAuthenticated: false, isLoading: false });
  },

  setLoading: (isLoading) => set({ isLoading }),
}));

if (typeof window !== 'undefined') {
  window.addEventListener('auth:unauthorized', () => {
    useAuthStore.getState().logout(false);
  });
  window.addEventListener('auth:token-refreshed', (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (detail?.accessToken) {
      useAuthStore.getState().setToken(detail.accessToken, detail.refreshToken);
    }
  });
  AuthBroadcastBus.subscribe((ev) => {
    if (ev.type === 'TOKEN_REFRESHED' && ev.accessToken) {
      useAuthStore.getState().setToken(ev.accessToken, ev.refreshToken);
      SocketClient.getSocket(ev.accessToken);
    } else if (ev.type === 'SIGNED_OUT') {
      useAuthStore.getState().logout(false);
    }
  });
}
