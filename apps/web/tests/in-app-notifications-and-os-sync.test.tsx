import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OsNotificationSyncService } from '../src/services/OsNotificationSyncService.js';
import { SocketClient } from '../src/services/socket.js';
import { PushNotificationService } from '../src/services/PushNotificationService.js';
import { ApiClient } from '../src/services/api.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useInAppNotificationStore } from '../src/stores/inAppNotificationStore.js';
import { InAppNotificationToastStack } from '../src/components/common/InAppNotificationToastStack.js';
import { useRealtimeSync } from '../src/hooks/useRealtimeSync.js';
import { useNotificationsList } from '../src/hooks/useNotificationsList.js';
import { notificationIdentityMap } from '../src/models/NotificationIdentityMap.js';
import { chatIdentityMap } from '../src/models/ChatIdentityMap.js';
import { NotificationController } from '../src/controllers/NotificationController.js';
import { ChatController } from '../src/controllers/ChatController.js';

const SyncHarness: React.FC = () => {
  useRealtimeSync();
  return null;
};

const ListHarness: React.FC<{ onState: (state: ReturnType<typeof useNotificationsList>) => void }> = ({ onState }) => {
  const state = useNotificationsList('all');
  onState(state);
  return <div>{state.isError ? 'ERROR_STATE' : 'OK_STATE'}</div>;
};

describe('In-App Notifications, OS Sync & Socket Recovery', () => {
  const originalNavigator = globalThis.navigator;

  beforeEach(() => {
    vi.restoreAllMocks();
    notificationIdentityMap.clear();
    chatIdentityMap.clear();
    NotificationController.resetForTests();
    PushNotificationService.resetForTests();
    useInAppNotificationStore.getState().clear();
    SocketClient.disconnect();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    useAuthStore.setState({
      isAuthenticated: true,
      token: 'tok-1',
      user: { id: 'me-1', username: 'me', name: 'Me', role: 'member' } as any,
      isLoading: false,
    });
  });

  afterEach(() => {
    SocketClient.disconnect();
    useInAppNotificationStore.getState().clear();
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: originalNavigator });
    vi.restoreAllMocks();
  });

  it('OsNotificationSyncService clears only matching OS notifications and updates app badge', async () => {
    const postMessage = vi.fn();
    const closed: string[] = [];
    const mockNotifications = [
      { tag: 'chat-c1', data: { url: '/chats?id=c1', category: 'messages', chatId: 'c1' }, close: () => closed.push('chat-c1') },
      { tag: 'chat-c2', data: { url: '/chats?id=c2', category: 'messages', chatId: 'c2' }, close: () => closed.push('chat-c2') },
      { tag: 'notif-comment-u1', data: { url: '/publication/p1', category: 'replies', publicationId: 'p1' }, close: () => closed.push('pub-p1') },
      { tag: 'notif-follow-u2', data: { url: '/alice', category: 'follows' }, close: () => closed.push('follow-u2') },
    ];
    const setAppBadge = vi.fn().mockResolvedValue(undefined);
    const clearAppBadge = vi.fn().mockResolvedValue(undefined);

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        serviceWorker: {
          controller: { postMessage },
          ready: Promise.resolve({ getNotifications: async () => mockNotifications }),
        },
        setAppBadge,
        clearAppBadge,
      },
    });

    await OsNotificationSyncService.clearNotifications('chat', 'c1');
    expect(postMessage).toHaveBeenCalledWith({ type: 'CLEAR_NOTIFICATIONS', scope: 'chat', chatId: 'c1' });
    expect(closed).toEqual(['chat-c1']);

    closed.length = 0;
    await OsNotificationSyncService.clearNotifications('notifications');
    expect(closed).toEqual(['pub-p1', 'follow-u2']);

    closed.length = 0;
    await OsNotificationSyncService.clearNotifications('publication', 'p1');
    expect(closed).toEqual(['pub-p1']);

    OsNotificationSyncService.syncAppBadge(4);
    expect(setAppBadge).toHaveBeenCalledWith(4);
    OsNotificationSyncService.syncAppBadge(0);
    expect(clearAppBadge).toHaveBeenCalled();
  });

  it('SocketClient refreshes access token when connect_error reports missing authentication', async () => {
    const handlers: Record<string, Function> = {};
    const mockSock: any = {
      connected: false,
      on: (ev: string, fn: Function) => { handlers[ev] = fn; },
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    const refreshSpy = vi.spyOn(ApiClient, 'refreshAccessToken').mockResolvedValue('fresh-jwt');
    (SocketClient as any).socket = mockSock;
    (SocketClient as any).lastAuthRetryAt = 0;
    (SocketClient as any).attachAuthErrorHandler(mockSock);

    await act(async () => {
      handlers['connect_error'](new Error('Autenticación de socket requerida.'));
      await Promise.resolve();
    });

    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(mockSock.connect).toHaveBeenCalledTimes(1);
  });

  it('useRealtimeSync manages in-app toasts, remote read sync, and client:return on reconnect', () => {
    const listeners: Record<string, Function[]> = {};
    const emitMock = vi.fn();
    const mockSocket: any = {
      connected: true,
      emit: emitMock,
      on: (ev: string, fn: Function) => {
        listeners[ev] = listeners[ev] || [];
        listeners[ev].push(fn);
      },
      off: (ev: string, fn: Function) => {
        listeners[ev] = (listeners[ev] || []).filter((f) => f !== fn);
      },
      disconnect: vi.fn(),
    };
    vi.spyOn(SocketClient, 'getSocket').mockReturnValue(mockSocket);
    const notifReadSpy = vi.spyOn(NotificationController, 'applyRemoteReadSync').mockImplementation(() => {});
    const chatReadSpy = vi.spyOn(ChatController, 'applyRemoteReadSync').mockImplementation(() => {});

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <SyncHarness />
      </QueryClientProvider>
    );

    const notif = {
      id: 'n-1',
      recipient_id: 'me-1',
      sender: { id: 'u-2', username: 'bob', name: 'Bob', role: 'member', icon_url: null, banner_url: null },
      type: 'comment' as const,
      target_publication_id: 'p-1',
      status: 'pending' as const,
      created_at: new Date().toISOString(),
    };

    // Not viewing /notifications -> enqueues toast
    act(() => {
      (listeners['notification'] || []).forEach((fn) => fn(notif));
    });
    expect(useInAppNotificationStore.getState().toasts).toHaveLength(1);
    expect(useInAppNotificationStore.getState().toasts[0].title).toContain('Bob');

    // Viewing /notifications -> does NOT enqueue toast
    useInAppNotificationStore.getState().clear();
    vi.spyOn(SocketClient, 'isViewingNotifications').mockReturnValue(true);
    act(() => {
      (listeners['notification'] || []).forEach((fn) => fn({ ...notif, id: 'n-2' }));
    });
    expect(useInAppNotificationStore.getState().toasts).toHaveLength(0);

    // Incoming DM in non-active chat -> enqueues toast
    vi.spyOn(SocketClient, 'isViewingNotifications').mockReturnValue(false);
    vi.spyOn(SocketClient, 'getActiveChatId').mockReturnValue(null);
    act(() => {
      (listeners['new_chat_message'] || []).forEach((fn) =>
        fn({
          id: 'm-1',
          chat_id: 'c-9',
          sender_id: 'u-2',
          sender: { id: 'u-2', username: 'bob', name: 'Bob' },
          content: 'Hola!',
          created_at: new Date().toISOString(),
        })
      );
    });
    expect(useInAppNotificationStore.getState().toasts).toHaveLength(1);
    expect(useInAppNotificationStore.getState().toasts[0].href).toBe('/chats?id=c-9');

    // Remote read sync events
    act(() => {
      (listeners['notifications:read'] || []).forEach((fn) => fn({ readAt: Date.now() }));
      (listeners['chat:read'] || []).forEach((fn) => fn({ chatId: 'c-9', readAt: Date.now() }));
    });
    expect(notifReadSpy).toHaveBeenCalledTimes(1);
    expect(chatReadSpy).toHaveBeenCalledWith('c-9', qc);

    // Disconnect -> reconnect triggers client:return
    emitMock.mockClear();
    act(() => {
      (listeners['disconnect'] || []).forEach((fn) => fn());
      (listeners['connect'] || []).forEach((fn) => fn());
    });
    expect(emitMock).toHaveBeenCalledWith('client:return', expect.objectContaining({ focused: true }));
  });

  it('InAppNotificationToastStack deduplicates by dedupeKey and removes toast on close', () => {
    act(() => {
      useInAppNotificationStore.getState().pushToast({
        dedupeKey: 'upvote:p1',
        kind: 'notification',
        title: 'Alice dio me gusta a tu publicación',
        username: 'alice',
        href: '/publication/p1',
      });
      useInAppNotificationStore.getState().pushToast({
        dedupeKey: 'upvote:p1',
        kind: 'notification',
        title: 'Bob y 1 más dieron me gusta',
        username: 'bob',
        href: '/publication/p1',
      });
    });

    const { container } = render(
      <MemoryRouter>
        <InAppNotificationToastStack />
      </MemoryRouter>
    );

    const cards = container.querySelectorAll('.oomfy-notif-toast');
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).toContain('Bob y 1 más dieron me gusta');
    expect(screen.queryByText(/Alice dio me gusta/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cerrar notificación de @bob/i }));
    expect(container.querySelectorAll('.oomfy-notif-toast')).toHaveLength(0);
  });

  it('useNotificationsList clears isError automatically after refetch recovery', async () => {
    const getSpy = vi.spyOn(ApiClient, 'get')
      .mockRejectedValueOnce(new Error('network blip'))
      .mockRejectedValueOnce(new Error('network blip'))
      .mockRejectedValueOnce(new Error('network blip'))
      .mockResolvedValue({ success: true, data: { notifications: [], pendingCount: 0, hasMore: false, nextCursor: null } });

    let latestState: ReturnType<typeof useNotificationsList> | null = null;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ListHarness onState={(s) => { latestState = s; }} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(
      () => {
        expect(getSpy.mock.calls.length).toBeGreaterThanOrEqual(4);
        expect(latestState?.isError).toBe(false);
        expect(screen.getByText('OK_STATE')).toBeInTheDocument();
      },
      { timeout: 8000 }
    );
  });

  it('PushNotificationService deduplicates concurrent syncSubscription and renewSubscription calls', async () => {
    const subscribeMock = vi.fn().mockResolvedValue({
      endpoint: 'https://fcm.googleapis.com/new',
      toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/new', keys: { p256dh: 'p256', auth: 'auth' } }),
    });
    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      value: { permission: 'granted' },
    });
    Object.defineProperty(window, 'PushManager', { configurable: true, value: class {} });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        serviceWorker: {
          ready: Promise.resolve({
            pushManager: {
              getSubscription: vi.fn().mockResolvedValue(null),
              subscribe: subscribeMock,
            },
          }),
        },
      },
    });

    const getSpy = vi.spyOn(ApiClient, 'get').mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({ success: true, publicKey: 'BA==' }), 20))
    );
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true });

    const [a, b] = await Promise.all([
      PushNotificationService.syncSubscription(),
      PushNotificationService.syncSubscription(),
    ]);

    expect(a).toBe(true);
    expect(b).toBe(true);
    expect(getSpy).toHaveBeenCalledTimes(1);
    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(subscribeMock).toHaveBeenCalledTimes(1);
  });
});
