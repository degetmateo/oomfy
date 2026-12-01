import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationsView } from '../src/views/NotificationsView.js';
import { PersistentViewHost } from '../src/components/layout/PersistentViewHost.js';
import { SocketClient } from '../src/services/socket.js';
import { ApiClient } from '../src/services/api.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useRealtimeSync } from '../src/hooks/useRealtimeSync.js';

describe('Frontend Socket Presence Sync for Push Suppression', () => {
  let emitMock: ReturnType<typeof vi.fn>;
  let listeners: Record<string, Function[]>;

  beforeEach(() => {
    vi.restoreAllMocks();
    SocketClient.disconnect();
    emitMock = vi.fn();
    listeners = {};
    const mockSocket = {
      connected: true,
      auth: { token: 'tok' },
      emit: emitMock,
      on: (ev: string, fn: Function) => {
        listeners[ev] = listeners[ev] || [];
        listeners[ev].push(fn);
      },
      off: (ev: string, fn: Function) => {
        listeners[ev] = (listeners[ev] || []).filter((f) => f !== fn);
      },
      disconnect: vi.fn(),
    } as any;
    (SocketClient as any).socket = mockSocket;
    vi.spyOn(SocketClient, 'getSocket').mockReturnValue(mockSocket);
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: { notifications: [], pendingCount: 0 } } as any);
    vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);
    useAuthStore.setState({
      isAuthenticated: true,
      token: 'tok',
      user: { id: 'u1', username: 'alice', name: 'Alice', role: 'member' } as any,
      isLoading: false,
    });
  });

  afterEach(() => {
    SocketClient.disconnect();
  });

  it('emits client:presence with viewingNotifications=true when NotificationsView is active and false when leaving', () => {
    const NavDriver: React.FC = () => {
      const navigate = useNavigate();
      return (
        <div>
          <button data-testid="go-notifs" onClick={() => navigate('/notifications')}>Notifs</button>
          <button data-testid="go-home" onClick={() => navigate('/')}>Home</button>
        </div>
      );
    };

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { getByTestId } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <NavDriver />
          <Routes>
            <Route element={<PersistentViewHost isChatsRoute={false} />}>
              <Route path="/" element={<div>Home View</div>} />
              <Route path="/notifications" element={<NotificationsView />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    act(() => {
      getByTestId('go-notifs').click();
    });

    expect(SocketClient.isViewingNotifications()).toBe(true);
    expect(emitMock).toHaveBeenCalledWith('client:presence', {
      activeChatId: null,
      viewingNotifications: true,
      visible: true,
    });

    emitMock.mockClear();
    act(() => {
      getByTestId('go-home').click();
    });

    expect(SocketClient.isViewingNotifications()).toBe(false);
    expect(emitMock).toHaveBeenCalledWith('client:presence', {
      activeChatId: null,
      viewingNotifications: false,
      visible: true,
    });
  });

  it('re-emits client:presence on socket connect and visibility transitions via useRealtimeSync', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const Harness: React.FC = () => {
      useRealtimeSync();
      return null;
    };

    render(
      <QueryClientProvider client={qc}>
        <Harness />
      </QueryClientProvider>
    );

    SocketClient.setActiveChat('chat-99');
    emitMock.mockClear();

    act(() => {
      (listeners['connect'] || []).forEach((fn) => fn());
    });

    expect(emitMock).toHaveBeenCalledWith('client:presence', {
      activeChatId: 'chat-99',
      viewingNotifications: false,
      visible: true,
    });

    emitMock.mockClear();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(emitMock).toHaveBeenCalledWith('client:presence', {
      activeChatId: 'chat-99',
      viewingNotifications: false,
      visible: false,
    });

    emitMock.mockClear();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(emitMock).toHaveBeenCalledWith('client:presence', {
      activeChatId: 'chat-99',
      viewingNotifications: false,
      visible: true,
    });
  });
});
