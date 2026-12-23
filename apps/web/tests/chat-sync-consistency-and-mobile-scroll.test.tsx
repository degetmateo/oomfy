import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ChatsView } from '../src/views/ChatsView.js';
import { MobileBottomNav } from '../src/components/layout/MobileBottomNav.js';
import { useRealtimeSync } from '../src/hooks/useRealtimeSync.js';
import { useChatMessages } from '../src/hooks/useChatMessages.js';
import { chatIdentityMap } from '../src/models/ChatIdentityMap.js';
import { ChatController } from '../src/controllers/ChatController.js';
import { ApiClient } from '../src/services/api.js';
import { SocketClient } from '../src/services/socket.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useUIStore } from '../src/stores/uiStore.js';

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

function mockMobileMedia(isMobile: boolean, standalone = false) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches:
      (query.includes('display-mode: standalone') && standalone) ||
      ((query.includes('max-width: 767px') || query.includes('max-width: 768px')) && isMobile),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as any;
}

const RealtimeBridge: React.FC = () => {
  useRealtimeSync();
  return null;
};

describe('Chat Sync Consistency & Mobile Scroll Stability', () => {
  const me = { id: 'u-me', username: 'me', name: 'Me', role: 'member' } as any;
  const chatA = {
    id: 'chat-a',
    participants: [
      { id: 'u-me', username: 'me', name: 'Me', icon_url: null },
      { id: 'u-ana', username: 'ana', name: 'Ana', icon_url: null },
    ],
    last_message: { id: 'm-a1', content: 'Viejo A', sender_id: 'u-ana', created_at: '2026-12-01T10:00:00Z' },
    unread_count: 0,
    updated_at: '2026-12-01T10:00:00Z',
  };
  const chatB = {
    id: 'chat-b',
    participants: [
      { id: 'u-me', username: 'me', name: 'Me', icon_url: null },
      { id: 'u-bob', username: 'bob', name: 'Bob', icon_url: null },
    ],
    last_message: { id: 'm-b1', content: 'Viejo B', sender_id: 'u-bob', created_at: '2026-12-01T10:30:00Z' },
    unread_count: 0,
    updated_at: '2026-12-01T10:30:00Z',
  };

  let mockSocket: ReturnType<typeof createMockSocket>;
  const origInnerHeight = window.innerHeight;
  const origVisualViewport = (window as any).visualViewport;

  beforeEach(() => {
    vi.restoreAllMocks();
    chatIdentityMap.clear();
    SocketClient.disconnect();
    useUIStore.setState({ isMobileChatRoomOpen: false, isMobileDrawerOpen: false });
    useAuthStore.setState({ isAuthenticated: true, token: 'tok', user: me, isLoading: false });
    mockSocket = createMockSocket();
    vi.spyOn(SocketClient, 'getSocket').mockReturnValue(mockSocket as any);
  });

  afterEach(() => {
    SocketClient.disconnect();
    window.innerHeight = origInnerHeight;
    (window as any).visualViewport = origVisualViewport;
    document.documentElement.classList.remove('mobile-chat-room-open');
    document.body.classList.remove('mobile-chat-room-open');
  });

  it('prevents stale /chats poll from reverting a newer realtime message under client/server clock skew', () => {
    // Client clock is ahead of server clock (e.g. 2026-12-23 vs server 2026-12-01)
    chatIdentityMap.ingestChats([chatA, chatB], Date.now(), true);

    chatIdentityMap.receiveRealtimeMessage(
      {
        id: 'm-a-rt',
        chat_id: 'chat-a',
        sender_id: 'u-ana',
        sender: { id: 'u-ana', username: 'ana', name: 'Ana' },
        content: 'Nuevo en vivo',
        created_at: '2026-12-01T11:00:00Z',
      },
      'u-me',
      false
    );

    expect(chatIdentityMap.getChats().map((c) => c.id)).toEqual(['chat-a', 'chat-b']);
    expect(chatIdentityMap.getChat('chat-a')?.last_message?.id).toBe('m-a-rt');

    // Stale read replica / delayed poll returns the older snapshot
    chatIdentityMap.ingestChats([chatA, chatB], Date.now(), true);

    expect(chatIdentityMap.getChats().map((c) => c.id)).toEqual(['chat-a', 'chat-b']);
    expect(chatIdentityMap.getChat('chat-a')?.last_message?.id).toBe('m-a-rt');
    expect(chatIdentityMap.getChat('chat-a')?.last_message?.content).toBe('Nuevo en vivo');
  });

  it('replaces optimistic temp-* last_message with confirmed server message even when client clock is ahead', () => {
    chatIdentityMap.ingestChats([chatA], Date.now(), true);
    const futureClientIso = '2026-12-23T12:00:00Z';
    const earlierServerIso = '2026-12-01T12:00:00Z';

    chatIdentityMap.upsertMessage('chat-a', {
      id: 'temp-123',
      chat_id: 'chat-a',
      sender_id: 'u-me',
      content: 'Enviando...',
      created_at: futureClientIso,
      deliveryState: 'sending',
    });
    expect(chatIdentityMap.getChat('chat-a')?.last_message?.id).toBe('temp-123');

    chatIdentityMap.upsertMessage(
      'chat-a',
      {
        id: 'm-server-1',
        chat_id: 'chat-a',
        sender_id: 'u-me',
        content: 'Enviando...',
        created_at: earlierServerIso,
      },
      'temp-123'
    );
    expect(chatIdentityMap.getChat('chat-a')?.last_message?.id).toBe('m-server-1');

    // Subsequent incoming server message with slightly later server time updates normally
    chatIdentityMap.receiveRealtimeMessage(
      {
        id: 'm-server-2',
        chat_id: 'chat-a',
        sender_id: 'u-ana',
        content: 'Respuesta real',
        created_at: '2026-12-01T12:01:00Z',
      },
      'u-me',
      false
    );
    expect(chatIdentityMap.getChat('chat-a')?.last_message?.id).toBe('m-server-2');
    expect(chatIdentityMap.getChat('chat-a')?.last_message?.content).toBe('Respuesta real');
  });

  it('preserves in-flight realtime messages during fetchMessages even when client clock is ahead', async () => {
    chatIdentityMap.ingestChats([chatA], Date.now(), true);
    vi.spyOn(ApiClient, 'get').mockImplementation(async () => {
      // Realtime message arrives mid-flight with skewed server timestamp
      chatIdentityMap.receiveRealtimeMessage(
        {
          id: 'm-inflight',
          chat_id: 'chat-a',
          sender_id: 'u-ana',
          content: 'En vuelo',
          created_at: '2026-12-01T10:05:00Z',
        },
        'u-me',
        false
      );
      return {
        success: true,
        data: [
          { id: 'm-a1', chat_id: 'chat-a', sender_id: 'u-ana', content: 'Viejo A', created_at: '2026-12-01T10:00:00Z' },
        ],
      } as any;
    });

    const result = await ChatController.fetchMessages('chat-a', { force: true, markRead: false });
    expect(result.some((m) => m.id === 'm-inflight')).toBe(true);
    expect(chatIdentityMap.hasMessage('chat-a', 'm-inflight')).toBe(true);
  });

  it('avoids notifying subscribers or replacing array references when ingestChats returns unchanged data', () => {
    chatIdentityMap.ingestChats([chatA, chatB], Date.now(), true);
    const refBefore = chatIdentityMap.getChats();
    const listener = vi.fn();
    const unsub = chatIdentityMap.subscribeChats(listener);

    chatIdentityMap.ingestChats([{ ...chatA }, { ...chatB }], Date.now() + 10_000, true);
    expect(listener).not.toHaveBeenCalled();
    expect(chatIdentityMap.getChats()).toBe(refBefore);
    unsub();
  });

  it('persists POST /chats/:id/read on mobile when opening a background-synced unread chat so unread never resurrects', async () => {
    mockMobileMedia(true);
    const unreadChatA = { ...chatA, unread_count: 2 };
    vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/chats') return { success: true, data: [unreadChatA] } as any;
      if (url.startsWith('/chats/chat-a/messages')) {
        return {
          success: true,
          data: [{ id: 'm-a1', chat_id: 'chat-a', sender_id: 'u-ana', sender: { id: 'u-ana', username: 'ana', name: 'Ana' }, content: 'Viejo A', created_at: '2026-12-01T10:00:00Z' }],
        } as any;
      }
      if (url === '/chats/unread-count') return { success: true, count: 2 } as any;
      return { success: true, data: [] } as any;
    });
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chats']}>
          <ChatsView />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Wait for syncChatsOnViewEnter to sync messages with mark_read=false
    await waitFor(() => expect(chatIdentityMap.hasMessage('chat-a', 'm-a1')).toBe(true));
    expect(chatIdentityMap.getChat('chat-a')?.unread_count).toBe(2);
    expect(postSpy).not.toHaveBeenCalledWith('/chats/chat-a/read');

    // Open chat-a on mobile -> must send POST /chats/chat-a/read exactly once
    fireEvent.click(container.querySelector('[data-chat-card-id="chat-a"]')!);
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/chats/chat-a/read'));
    expect(chatIdentityMap.getChat('chat-a')?.unread_count).toBe(0);
    expect(postSpy.mock.calls.filter(([url]) => url === '/chats/chat-a/read')).toHaveLength(1);

    // Subsequent stale poll within 3s must NOT resurrect unread
    chatIdentityMap.ingestChats([unreadChatA], Date.now(), true);
    expect(chatIdentityMap.getChat('chat-a')?.unread_count).toBe(0);
  });

  it('refreshes chats on client:sync even when activeChatId is null and missed_messages is empty', async () => {
    const getSpy = vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/chats') {
        return {
          success: true,
          data: [{ ...chatA, last_message: { id: 'm-bg-new', content: 'Actualizado', sender_id: 'u-ana', created_at: '2026-12-01T15:00:00Z' }, unread_count: 1 }],
        } as any;
      }
      return { success: true, data: [] } as any;
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <RealtimeBridge />
      </QueryClientProvider>
    );

    act(() => {
      mockSocket.trigger('client:sync', {
        serverTime: Date.now(),
        unread_notifications_count: 0,
        unread_messages_count: 1,
        rejoined_chats: [],
        missed_notifications: [],
        missed_messages: {},
      });
    });

    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/chats'));
    await waitFor(() => expect(chatIdentityMap.getChat('chat-a')?.last_message?.id).toBe('m-bg-new'));
  });

  it('ignores delete-message events targeting a different chatId in isolated useChatMessages panes', () => {
    chatIdentityMap.ingestMessages('chat-a', [
      { id: 'm-shared', chat_id: 'chat-a', sender_id: 'u-me', content: 'Msg A', created_at: '2026-12-01T10:00:00Z' },
    ], 'replace', Date.now(), true, false);
    chatIdentityMap.ingestMessages('chat-b', [
      { id: 'm-shared', chat_id: 'chat-b', sender_id: 'u-bob', content: 'Msg B', created_at: '2026-12-01T10:01:00Z' },
    ], 'replace', Date.now(), true, false);

    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [] } as any);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: any) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    renderHook(() => useChatMessages('chat-a', 'u-me', vi.fn()), { wrapper });
    renderHook(() => useChatMessages('chat-b', 'u-me', vi.fn()), { wrapper });

    act(() => {
      mockSocket.trigger('delete-message', { chatId: 'chat-b', messageId: 'm-shared' });
    });

    expect(chatIdentityMap.hasMessage('chat-a', 'm-shared')).toBe(true);
    expect(chatIdentityMap.hasMessage('chat-b', 'm-shared')).toBe(false);
  });

  it('does not trigger scroll nudge or #root reflow during normal mobile inbox scroll, and preserves inbox scrollTop', () => {
    mockMobileMedia(true, true);
    const origStandalone = Object.getOwnPropertyDescriptor(window.navigator, 'standalone');
    Object.defineProperty(window.navigator, 'standalone', { configurable: true, value: true });

    window.innerHeight = 844;
    const vvListeners: Record<string, Array<() => void>> = {};
    (window as any).visualViewport = {
      height: 844,
      offsetTop: 0,
      addEventListener: vi.fn((ev: string, cb: () => void) => { (vvListeners[ev] ||= []).push(cb); }),
      removeEventListener: vi.fn(),
    };

    const rootEl = document.createElement('div');
    rootEl.id = 'root';
    document.body.appendChild(rootEl);
    const offsetHeightSpy = vi.spyOn(rootEl, 'offsetHeight', 'get').mockReturnValue(844);
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(0);
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    chatIdentityMap.ingestChats([chatA, chatB], Date.now(), true);
    chatIdentityMap.ingestMessages('chat-a', [
      { id: 'm-a1', chat_id: 'chat-a', sender_id: 'u-ana', sender: { id: 'u-ana', username: 'ana', name: 'Ana' }, content: 'Viejo A', created_at: '2026-12-01T10:00:00Z' },
    ], 'replace', Date.now(), true, false);
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [] } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.useFakeTimers();
    try {
      const { container } = render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/chats']}>
            <ChatsView />
            <MobileBottomNav />
          </MemoryRouter>
        </QueryClientProvider>
      );

      const nav = screen.getByRole('navigation', { name: 'Navegación móvil' });
      vi.spyOn(nav, 'getBoundingClientRect').mockReturnValue({
        bottom: 844, height: 64, top: 780, left: 0, right: 390, width: 390, x: 0, y: 780, toJSON: () => ({}),
      } as DOMRect);

      scrollToSpy.mockClear();
      offsetHeightSpy.mockClear();

      act(() => {
        for (const cb of vvListeners['scroll'] || []) cb();
        vi.advanceTimersByTime(400);
      });

      expect(scrollToSpy).not.toHaveBeenCalled();
      expect(offsetHeightSpy).not.toHaveBeenCalled();

      // Verify MobileChatInbox preserves scrollTop across open -> back
      const inboxScroller = container.querySelector('[data-mobile-chat-inbox="true"] .overflow-y-auto') as HTMLDivElement;
      let storedTop = 260;
      Object.defineProperty(inboxScroller, 'scrollTop', {
        configurable: true,
        get: () => storedTop,
        set: (v: number) => { storedTop = v; },
      });
      fireEvent.scroll(inboxScroller);

      fireEvent.click(container.querySelector('[data-chat-card-id="chat-a"]')!);
      // Simulate browser resetting scrollTop to 0 while hidden (height: 0)
      storedTop = 0;

      fireEvent.click(screen.getByRole('button', { name: 'Volver atrás' }));
      expect(storedTop).toBe(260);
    } finally {
      vi.useRealTimers();
      rootEl.remove();
      if (origStandalone) Object.defineProperty(window.navigator, 'standalone', origStandalone);
      else delete (window.navigator as any).standalone;
    }
  });

  it('loads paginated chats via cursor in both Desktop and Mobile and preserves loaded pages across page-1 refreshes', async () => {
    const chatC = {
      id: 'chat-c',
      participants: [
        { id: 'u-me', username: 'me', name: 'Me', icon_url: null },
        { id: 'u-carla', username: 'carla', name: 'Carla', icon_url: null },
      ],
      last_message: { id: 'm-c1', content: 'Chat antiguo C', sender_id: 'u-carla', created_at: '2026-11-10T10:00:00Z' },
      unread_count: 0,
      updated_at: '2026-11-10T10:00:00Z',
    };
    const getSpy = vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/chats') {
        return { success: true, data: [chatB, chatA], hasMore: true, nextCursor: '1796121000000|chat-a', totalUnread: 2 } as any;
      }
      if (url.startsWith('/chats?limit=20&cursor=')) {
        return { success: true, data: [chatC], hasMore: false, nextCursor: null, totalUnread: 2 } as any;
      }
      return { success: true, data: [] } as any;
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    // Desktop pagination
    mockMobileMedia(false);
    const desktop = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chats']}>
          <ChatsView />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(desktop.container.querySelector('[data-chat-card-id="chat-b"]')).toBeInTheDocument());
    expect(desktop.container.querySelector('[data-chat-card-id="chat-c"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cargar más chats' }));
    await waitFor(() => expect(desktop.container.querySelector('[data-chat-card-id="chat-c"]')).toBeInTheDocument());
    expect(getSpy).toHaveBeenCalledWith('/chats?limit=20&cursor=1796121000000%7Cchat-a');
    expect(screen.queryByRole('button', { name: 'Cargar más chats' })).toBeNull();
    desktop.unmount();

    // Mobile pagination + page-1 refresh must NOT clobber deeper cursor
    chatIdentityMap.clear();
    mockMobileMedia(true);
    let page1Calls = 0;
    getSpy.mockImplementation(async (url: string) => {
      if (url === '/chats') {
        page1Calls += 1;
        return {
          success: true,
          data: [chatB],
          hasMore: true,
          nextCursor: page1Calls === 1 ? '1796121000000|chat-b' : '1796121000000|chat-b',
        } as any;
      }
      if (url.startsWith('/chats?limit=20&cursor=1796121000000%7Cchat-b')) {
        return { success: true, data: [chatA], hasMore: true, nextCursor: '1796000000000|chat-a' } as any;
      }
      if (url.startsWith('/chats?limit=20&cursor=1796000000000%7Cchat-a')) {
        return { success: true, data: [chatC], hasMore: false, nextCursor: null } as any;
      }
      return { success: true, data: [] } as any;
    });

    const qcMobile = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const mobile = render(
      <QueryClientProvider client={qcMobile}>
        <MemoryRouter initialEntries={['/chats']}>
          <ChatsView />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(mobile.container.querySelector('[data-chat-card-id="chat-b"]')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Cargar más chats' }));
    await waitFor(() => expect(mobile.container.querySelector('[data-chat-card-id="chat-a"]')).toBeInTheDocument());

    // Periodic page-1 refresh must preserve deeper cursor (chat-a, not revert to chat-b)
    await ChatController.fetchChats(qcMobile);
    expect(chatIdentityMap.getChatsNextCursor()).toBe('1796000000000|chat-a');

    fireEvent.click(screen.getByRole('button', { name: 'Cargar más chats' }));
    await waitFor(() => expect(mobile.container.querySelector('[data-chat-card-id="chat-c"]')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Cargar más chats' })).toBeNull();
  });
});
