import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ChatsView } from '../src/views/ChatsView.js';
import { ViewActivityProvider } from '../src/contexts/ViewActivityContext.js';
import { useRealtimeSync } from '../src/hooks/useRealtimeSync.js';
import { useNavBadges } from '../src/hooks/useNavBadges.js';
import { chatIdentityMap } from '../src/models/ChatIdentityMap.js';
import { RoutePrefetchService } from '../src/services/RoutePrefetchService.js';
import { ApiClient } from '../src/services/api.js';
import { SocketClient } from '../src/services/socket.js';
import { useAuthStore } from '../src/stores/authStore.js';

function createMockSocket() {
  const listeners = new Map<string, Set<Function>>();
  return {
    connected: true,
    on: (ev: string, fn: Function) => { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev)!.add(fn); },
    once: (ev: string, fn: Function) => { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev)!.add(fn); },
    off: (ev: string, fn: Function) => listeners.get(ev)?.delete(fn),
    emit: vi.fn(),
    connect: vi.fn(),
    trigger: (ev: string, data?: any) => listeners.get(ev)?.forEach((fn) => fn(data)),
  };
}

const RealtimeBridge: React.FC = () => { useRealtimeSync(); return null; };
const BadgeProbe: React.FC = () => {
  const { unreadMessages } = useNavBadges();
  return <span data-testid="nav-unread-badge">{unreadMessages}</span>;
};

describe('Chat MVC Sync on View Enter, Prefetch & Hydration Safety', () => {
  const me = { id: 'u-me', username: 'me', name: 'Me', role: 'member' } as any;
  const oldChatA = {
    id: 'chat-a',
    participants: [{ id: 'u-me', username: 'me', name: 'Me' }, { id: 'u-ana', username: 'ana', name: 'Ana' }],
    last_message: { id: 'm-a-old', content: 'Preview vieja A', sender_id: 'u-ana', created_at: '2026-12-10T10:00:00Z' },
    unread_count: 0,
    updated_at: '2026-12-10T10:00:00Z',
  };
  const oldChatB = {
    id: 'chat-b',
    participants: [{ id: 'u-me', username: 'me', name: 'Me' }, { id: 'u-bob', username: 'bob', name: 'Bob' }],
    last_message: { id: 'm-b-old', content: 'Preview vieja B', sender_id: 'u-bob', created_at: '2026-12-10T11:00:00Z' },
    unread_count: 0,
    updated_at: '2026-12-10T11:00:00Z',
  };

  let mockSocket: ReturnType<typeof createMockSocket>;

  beforeEach(() => {
    vi.restoreAllMocks();
    chatIdentityMap.clear();
    SocketClient.setActiveChat(null);
    useAuthStore.setState({ isAuthenticated: true, token: 'tok', user: me, isLoading: false });
    mockSocket = createMockSocket();
    vi.spyOn(SocketClient, 'getSocket').mockReturnValue(mockSocket as any);
  });

  it('updates chat previews, order, unread counts, and stale messages on entering /chats even after old hydration and prefetch', async () => {
    // 1. Hydrate stale IndexedDB/boot snapshot
    chatIdentityMap.hydrateSnapshot({
      chats: [oldChatB, oldChatA],
      messagesByChat: {
        'chat-a': [{ id: 'm-a-old', chat_id: 'chat-a', sender_id: 'u-ana', sender: { id: 'u-ana', username: 'ana', name: 'Ana' }, content: 'Mensaje viejo A', created_at: '2026-12-10T10:00:00Z' }],
        'chat-b': [{ id: 'm-b-old', chat_id: 'chat-b', sender_id: 'u-bob', sender: { id: 'u-bob', username: 'bob', name: 'Bob' }, content: 'Mensaje viejo B', created_at: '2026-12-10T11:00:00Z' }],
      },
    });

    const freshChatA = {
      ...oldChatA,
      last_message: { id: 'm-a-new', content: 'Mensaje nuevo A!', sender_id: 'u-ana', created_at: '2026-12-17T12:00:00Z' },
      unread_count: 2,
      updated_at: '2026-12-17T12:00:00Z',
    };
    const freshChatB = { ...oldChatB };

    const getSpy = vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/chats') return { success: true, data: [freshChatA, freshChatB] } as any;
      if (url.startsWith('/chats/chat-a/messages')) {
        return {
          success: true,
          data: [
            { id: 'm-a-old', chat_id: 'chat-a', sender_id: 'u-ana', sender: { id: 'u-ana', username: 'ana', name: 'Ana' }, content: 'Mensaje viejo A', created_at: '2026-12-10T10:00:00Z' },
            { id: 'm-a-new', chat_id: 'chat-a', sender_id: 'u-ana', sender: { id: 'u-ana', username: 'ana', name: 'Ana' }, content: 'Mensaje nuevo A!', created_at: '2026-12-17T12:00:00Z' },
          ],
        } as any;
      }
      if (url.startsWith('/chats/chat-b/messages')) {
        return {
          success: true,
          data: [
            { id: 'm-b-old', chat_id: 'chat-b', sender_id: 'u-bob', sender: { id: 'u-bob', username: 'bob', name: 'Bob' }, content: 'Mensaje viejo B', created_at: '2026-12-10T11:00:00Z' },
          ],
        } as any;
      }
      if (url === '/chats/unread-count') return { success: true, count: 2 } as any;
      return { success: true, data: [] } as any;
    });
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // 2. Hover prefetch before clicking Mensajes
    RoutePrefetchService.prefetchRouteData(qc, '/chats');
    await waitFor(() => expect(chatIdentityMap.getChat('chat-a')?.last_message?.id).toBe('m-a-new'));

    // 3. Enter /chats without opening any specific chat
    const { container } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chats']}>
          <BadgeProbe />
          <ChatsView />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      const cards = Array.from(container.querySelectorAll('[data-chat-card-id]')).map((el) => el.getAttribute('data-chat-card-id'));
      expect(cards).toEqual(['chat-a', 'chat-b']);
    });

    // Preview & unread badge updated immediately without opening chat-a
    const cardA = container.querySelector('[data-chat-card-id="chat-a"]')!;
    expect(cardA).toHaveTextContent('Mensaje nuevo A!');
    expect(cardA).toHaveTextContent('2');
    expect(screen.getByTestId('nav-unread-badge')).toHaveTextContent('2');

    // Background message sync happened with mark_read=false and did NOT prematurely mark chat-a read
    await waitFor(() => expect(chatIdentityMap.hasMessage('chat-a', 'm-a-new')).toBe(true));
    expect(getSpy).toHaveBeenCalledWith(expect.stringMatching(/^\/chats\/chat-a\/messages\?limit=30.*mark_read=false/));
    expect(postSpy).not.toHaveBeenCalledWith('/chats/chat-a/read');

    // Opening chat-a now clears unread & marks as read cleanly
    fireEvent.click(cardA);
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/chats/chat-a/read'));
    expect(screen.getByTestId('nav-unread-badge')).toHaveTextContent('0');
  });

  it('re-syncs chats and stale messages when returning to a persistently mounted ChatsView', async () => {
    let phase = 1;
    vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/chats') {
        return {
          success: true,
          data: [
            phase === 1
              ? oldChatA
              : {
                  ...oldChatA,
                  last_message: { id: 'm-a-return', content: 'Llegó mientras estabas fuera', sender_id: 'u-ana', created_at: '2026-12-17T13:00:00Z' },
                  unread_count: 1,
                  updated_at: '2026-12-17T13:00:00Z',
                },
          ],
        } as any;
      }
      if (url.startsWith('/chats/chat-a/messages')) {
        return {
          success: true,
          data: phase === 1
            ? [{ id: 'm-a-old', chat_id: 'chat-a', sender_id: 'u-ana', sender: { id: 'u-ana', username: 'ana', name: 'Ana' }, content: 'Mensaje viejo A', created_at: '2026-12-10T10:00:00Z' }]
            : [
                { id: 'm-a-old', chat_id: 'chat-a', sender_id: 'u-ana', sender: { id: 'u-ana', username: 'ana', name: 'Ana' }, content: 'Mensaje viejo A', created_at: '2026-12-10T10:00:00Z' },
                { id: 'm-a-return', chat_id: 'chat-a', sender_id: 'u-ana', sender: { id: 'u-ana', username: 'ana', name: 'Ana' }, content: 'Llegó mientras estabas fuera', created_at: '2026-12-17T13:00:00Z' },
              ],
        } as any;
      }
      return { success: true, data: [] } as any;
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const renderTree = (active: boolean) => (
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chats']}>
          <ViewActivityProvider isActive={active} viewKey="/chats" isPersistent>
            <ChatsView />
          </ViewActivityProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const { container, rerender } = render(renderTree(true));
    await waitFor(() => expect(container.querySelector('[data-chat-card-id="chat-a"]')).toHaveTextContent('Preview vieja A'));

    // User navigates away -> view becomes inactive, new message arrives on server
    rerender(renderTree(false));
    phase = 2;

    // User returns to /chats -> both preview and messages update automatically!
    rerender(renderTree(true));
    await waitFor(() => {
      expect(container.querySelector('[data-chat-card-id="chat-a"]')).toHaveTextContent('Llegó mientras estabas fuera');
    });
    await waitFor(() => expect(chatIdentityMap.hasMessage('chat-a', 'm-a-return')).toBe(true));
  });

  it('prevents stale hydrateSnapshot from overwriting fresher live chat data and keeps realtime unread idempotent across hooks', async () => {
    const freshChat = {
      ...oldChatA,
      last_message: { id: 'm-live', content: 'En vivo reciente', sender_id: 'u-ana', created_at: '2026-12-17T14:00:00Z' },
      unread_count: 1,
      updated_at: '2026-12-17T14:00:00Z',
    };
    chatIdentityMap.ingestChats([freshChat], Date.now(), true);
    // Late IndexedDB hydration arrives after live fetch
    chatIdentityMap.hydrateSnapshot({
      chats: [oldChatA],
      messagesByChat: {
        'chat-a': [{ id: 'm-a-old', chat_id: 'chat-a', sender_id: 'u-ana', sender: { id: 'u-ana', username: 'ana', name: 'Ana' }, content: 'Mensaje viejo A', created_at: '2026-12-10T10:00:00Z' }],
      },
    });
    expect(chatIdentityMap.getChat('chat-a')?.last_message?.id).toBe('m-live');
    expect(chatIdentityMap.getChat('chat-a')?.last_message?.content).toBe('En vivo reciente');

    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [freshChat] } as any);
    vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chats']}>
          <RealtimeBridge />
          <ChatsView />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(container.querySelector('[data-chat-card-id="chat-a"]')).toBeInTheDocument());

    act(() => {
      const rtMsg = {
        id: 'm-rt-99',
        chat_id: 'chat-a',
        sender_id: 'u-ana',
        sender: { id: 'u-ana', username: 'ana', name: 'Ana' },
        content: 'Segundo en vivo',
        created_at: '2026-12-17T14:05:00Z',
      };
      mockSocket.trigger('new_chat_message', rtMsg);
      mockSocket.trigger('new-message', rtMsg);
    });

    expect(chatIdentityMap.getChat('chat-a')?.unread_count).toBe(2);
    const rqChats = (qc.getQueryData(['chats']) as any)?.data;
    expect(rqChats?.[0]?.unread_count).toBe(2);
  });
});
