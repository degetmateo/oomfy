import { useEffect } from 'react';
import { ApiClient } from '../services/api.js';
import { getAccessToken } from '../services/sessionTokenMemory.js';
import { isAccessTokenExpiringSoon } from '../services/sessionSync.js';
import { useAuthStore } from '../stores/authStore.js';

export function useProactiveSessionRefresh(onProfileSyncNeeded: () => Promise<void>): void {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;

    const refreshIfNeeded = async () => {
      if (cancelled) return;
      const current = getAccessToken();
      if (current && !isAccessTokenExpiringSoon(current)) return;
      const token = await ApiClient.refreshAccessToken();
      if (cancelled) return;
      if (token) {
        useAuthStore.getState().setToken(token);
        if (!useAuthStore.getState().user) await onProfileSyncNeeded();
      } else if (ApiClient.getLastRefreshStatus() === 'revoked') {
        useAuthStore.getState().logout(false);
      }
    };

    const onVisible = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void refreshIfNeeded();
      }
    };

    const interval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void refreshIfNeeded();
      }
    }, 60_000);

    window.addEventListener('online', refreshIfNeeded);
    window.addEventListener('pageshow', onVisible);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener('online', refreshIfNeeded);
      window.removeEventListener('pageshow', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isAuthenticated, onProfileSyncNeeded]);
}
