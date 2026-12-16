import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AUTH_ERROR_CODES } from '@oomfy/shared';
import { ApiClient } from '../src/services/api.js';
import { setAccessToken } from '../src/services/sessionTokenMemory.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useSessionInitializer } from '../src/hooks/useSessionInitializer.js';
import { ProtectedRoute } from '../src/components/auth/ProtectedRoute.js';
import { SessionsSettingsTab } from '../src/components/settings/SessionsSettingsTab.js';

const BootTestApp: React.FC = () => {
  useSessionInitializer();
  return (
    <Routes>
      <Route path="/signin" element={<div>Login View</div>} />
      <Route path="/feed" element={<ProtectedRoute><div>Feed Content</div></ProtectedRoute>} />
    </Routes>
  );
};

describe('Frontend Session Resilience (Multi-OS / Browser / PWA)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    setAccessToken(null);
    (ApiClient as any).resetRefreshStatusForTests?.();
    useAuthStore.setState({ user: null, token: null, isAuthenticated: false, isLoading: true });
  });

  it('retries transient 503/network errors on /auth/refresh without deleting oomfy_refresh_token', async () => {
    localStorage.setItem('oomfy_refresh_token', 'rt-keep-me');
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Service Unavailable', { status: 503, headers: { 'content-type': 'text/plain' } }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, accessToken: 'at-recovered', refreshToken: 'rt-keep-me' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }));

    const token = await ApiClient.refreshAccessToken();
    expect(token).toBe('at-recovered');
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(localStorage.getItem('oomfy_refresh_token')).toBe('rt-keep-me');
    expect((ApiClient as any).getLastRefreshStatus()).toBe('ok');
  });

  it('preserves optimistic session from cached user on transient boot error and recovers on online event', async () => {
    localStorage.setItem('oomfy_refresh_token', 'rt-boot');
    localStorage.setItem('oomfy_cached_user', JSON.stringify({ id: 'u1', username: 'alice', name: 'Alice', role: 'member' }));

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Bad Gateway', { status: 502 }))
      .mockResolvedValueOnce(new Response('Bad Gateway', { status: 502 }))
      .mockResolvedValueOnce(new Response('Bad Gateway', { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, accessToken: 'at-online', refreshToken: 'rt-boot' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: { id: 'u1', username: 'alice', name: 'Alice', role: 'member' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }));

    render(<MemoryRouter initialEntries={['/feed']}><BootTestApp /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('Feed Content')).toBeInTheDocument());
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(localStorage.getItem('oomfy_refresh_token')).toBe('rt-boot');

    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(useAuthStore.getState().token).toBe('at-online'));
  });

  it('does NOT log out cookie-only users on transient refresh error after 401, but DOES log out on SESSION_REVOKED', async () => {
    setAccessToken('expired-at');
    useAuthStore.setState({
      user: { id: 'u1', username: 'alice', name: 'Alice', role: 'member' } as any,
      token: 'expired-at',
      isAuthenticated: true,
      isLoading: false,
    });

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Expired' }), { status: 401, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response('Gateway Timeout', { status: 504 }))
      .mockResolvedValueOnce(new Response('Gateway Timeout', { status: 504 }))
      .mockResolvedValueOnce(new Response('Gateway Timeout', { status: 504 }));

    await expect(ApiClient.get('/members/me')).rejects.toThrow();
    expect(useAuthStore.getState().isAuthenticated).toBe(true);

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Expired' }), { status: 401, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: false, code: AUTH_ERROR_CODES.SESSION_REVOKED, message: 'Sesión revocada' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }));

    await expect(ApiClient.get('/members/me')).rejects.toThrow();
    await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(false));
  });

  it('keeps refresh token on 403 ORIGIN_FORBIDDEN and clears it on 403 ACCOUNT_SUSPENDED', async () => {
    localStorage.setItem('oomfy_refresh_token', 'rt-sec');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, code: AUTH_ERROR_CODES.ORIGIN_FORBIDDEN, message: 'Origin blocked' }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      })
    );

    expect(await ApiClient.refreshAccessToken()).toBeNull();
    expect((ApiClient as any).getLastRefreshStatus()).toBe('transient');
    expect(localStorage.getItem('oomfy_refresh_token')).toBe('rt-sec');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, code: AUTH_ERROR_CODES.ACCOUNT_SUSPENDED, message: 'Suspendida' }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      })
    );

    expect(await ApiClient.refreshAccessToken()).toBeNull();
    expect((ApiClient as any).getLastRefreshStatus()).toBe('revoked');
    expect(localStorage.getItem('oomfy_refresh_token')).toBeNull();
  });

  it('restores refresh token from backup storage when localStorage was purged', async () => {
    const backup = await import('../src/services/sessionStorageBackup.js');
    await backup.writeBackupRefreshToken('rt-from-idb');
    expect(localStorage.getItem('oomfy_refresh_token')).toBeNull();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, accessToken: 'at-idb', refreshToken: 'rt-from-idb' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    const token = await ApiClient.refreshAccessToken();
    expect(token).toBe('at-idb');
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/auth/refresh'), expect.objectContaining({
      body: JSON.stringify({ refreshToken: 'rt-from-idb' }),
    }));
    expect(localStorage.getItem('oomfy_refresh_token')).toBe('rt-from-idb');
  });

  it('renders current session badge and last_active_at in SessionsSettingsTab', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.spyOn(ApiClient, 'get').mockResolvedValueOnce({
      success: true,
      data: [
        {
          id: 's-cur',
          user_id: 'u1',
          ip: '203.0.113.5',
          platform: 'Android • Brave (PWA)',
          created_at: '2026-11-01T10:00:00.000Z',
          last_active_at: '2026-12-16T00:00:00.000Z',
          is_current: true,
        },
      ],
    });

    render(
      <QueryClientProvider client={qc}>
        <SessionsSettingsTab />
      </QueryClientProvider>
    );

    expect(await screen.findByText('Sesión actual')).toBeInTheDocument();
    expect(screen.getByText('Android • Brave (PWA)')).toBeInTheDocument();
    expect(screen.getByText(/Última actividad:/i)).toBeInTheDocument();
  });
});
