import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ChatsView } from '../src/views/ChatsView.js';
import { MobileBottomNav } from '../src/components/layout/MobileBottomNav.js';
import { MobileChatComposer } from '../src/components/chat/mobile/MobileChatComposer.js';
import { MobileChatRoom } from '../src/components/chat/mobile/MobileChatRoom.js';
import { useRealtimeSync } from '../src/hooks/useRealtimeSync.js';
import { chatIdentityMap } from '../src/models/ChatIdentityMap.js';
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

function mockMobileMedia(isMobile: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('max-width: 767px') || query.includes('max-width: 768px') ? isMobile : false,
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

describe('Mobile vs Desktop Dual MVC Chat Interfaces & Virtual Keyboard', () => {
  const me = { id: 'u-me', username: 'me', name: 'Me', role: 'member' } as any;
  const chatA = {
    id: 'chat-a',
    participants: [
      { id: 'u-me', username: 'me', name: 'Me', icon_url: null },
      { id: 'u-ana', username: 'ana', name: 'Ana', icon_url: null },
    ],
    last_message: { id: 'm-a1', content: 'Hola Ana', sender_id: 'u-me', created_at: '2026-12-01T10:00:00Z' },
    unread_count: 0,
    updated_at: '2026-12-01T10:00:00Z',
  };

  let mockSocket: ReturnType<typeof createMockSocket>;
  const origInnerHeight = window.innerHeight;
  const origVisualViewport = (window as any).visualViewport;

  beforeEach(() => {
    vi.restoreAllMocks();
    chatIdentityMap.clear();
    SocketClient.setActiveChat(null);
    useUIStore.setState({ isMobileChatRoomOpen: false, isMobileDrawerOpen: false });
    useAuthStore.setState({ isAuthenticated: true, token: 'tok', user: me, isLoading: false });
    mockSocket = createMockSocket();
    vi.spyOn(SocketClient, 'getSocket').mockReturnValue(mockSocket as any);
    document.documentElement.classList.remove('mobile-chat-room-open');
    document.body.classList.remove('mobile-chat-room-open');
  });

  afterEach(() => {
    window.innerHeight = origInnerHeight;
    (window as any).visualViewport = origVisualViewport;
    document.documentElement.classList.remove('mobile-chat-room-open');
    document.body.classList.remove('mobile-chat-room-open');
  });

  it('dispatches DesktopChatsView on desktop and MobileChatsView on mobile', () => {
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [chatA] } as any);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    mockMobileMedia(false);
    const { container, unmount } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chats']}>
          <ChatsView />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(container.querySelector('[data-chat-interface="desktop"]')).toBeInTheDocument();
    expect(container.querySelector('[data-chat-interface="mobile"]')).toBeNull();
    unmount();

    mockMobileMedia(true);
    const mobileRender = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chats']}>
          <ChatsView />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(mobileRender.container.querySelector('[data-chat-interface="mobile"]')).toBeInTheDocument();
    expect(mobileRender.container.querySelector('[data-chat-interface="desktop"]')).toBeNull();
  });

  it('shares MVC model & realtime events on mobile and cleanly unmounts/remounts MobileBottomNav around chat room', () => {
    mockMobileMedia(true);
    chatIdentityMap.ingestChats([chatA], Date.now());
    chatIdentityMap.ingestMessages('chat-a', [
      { id: 'm-a1', chat_id: 'chat-a', sender_id: 'u-me', sender: me, content: 'Hola Ana', created_at: '2026-12-01T10:00:00Z' },
    ], 'replace', Date.now(), true, false);

    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [] } as any);
    vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true, data: { id: 'm-sent', chat_id: 'chat-a', sender_id: 'u-me', sender: me, content: 'Desde móvil', created_at: '2026-12-01T10:01:00Z' } } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chats']}>
          <RealtimeBridge />
          <ChatsView />
          <MobileBottomNav />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Inbox visible + MobileBottomNav mounted
    expect(container.querySelector('[data-mobile-chat-inbox="true"]')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Navegación móvil' })).toBeInTheDocument();

    // Realtime typing updates MobileChatInbox card from MVC model
    act(() => {
      mockSocket.trigger('user-typing', { chatId: 'chat-a', userId: 'u-ana', username: 'ana' });
    });
    expect(container.querySelector('[data-chat-card-id="chat-a"]')).toHaveTextContent('ana está escribiendo...');

    // Open chat room -> MobileBottomNav unmounts completely (no fixed bar stretching bug!)
    fireEvent.click(container.querySelector('[data-chat-card-id="chat-a"]')!);
    expect(container.querySelector('[data-mobile-chat-room="true"]')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Navegación móvil' })).toBeNull();
    expect(useUIStore.getState().isMobileChatRoomOpen).toBe(true);

    // Incoming realtime message + typing stop reflect in MobileChatRoom
    act(() => {
      mockSocket.trigger('new_chat_message', {
        id: 'm-a2', chat_id: 'chat-a', sender_id: 'u-ana',
        sender: { id: 'u-ana', username: 'ana', name: 'Ana' },
        content: 'Mensaje entrante mobile', created_at: '2026-12-01T10:02:00Z',
      });
    });
    expect(container.querySelector('[data-mobile-chat-room="true"]')).toHaveTextContent('Mensaje entrante mobile');

    // Optimistic send works from MobileChatComposer
    const textarea = screen.getByPlaceholderText('Escribe un mensaje...');
    fireEvent.change(textarea, { target: { value: 'Desde móvil' } });
    fireEvent.click(screen.getByRole('button', { name: /enviar mensaje/i }));
    expect(container.querySelector('[data-mobile-chat-room="true"]')).toHaveTextContent('Desde móvil');

    // Tap Back -> returns to inbox and remounts MobileBottomNav cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Volver atrás' }));
    expect(container.querySelector('[data-mobile-chat-inbox="true"]')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Navegación móvil' })).toBeInTheDocument();
    expect(useUIStore.getState().isMobileChatRoomOpen).toBe(false);
  });

  it('keeps MobileChatInbox DOM and avatar elements mounted across opening a chat room and returning', () => {
    mockMobileMedia(true);
    const chatWithAvatar = {
      ...chatA,
      participants: [
        { id: 'u-me', username: 'me', name: 'Me', icon_url: null },
        { id: 'u-ana', username: 'ana', name: 'Ana', icon_url: 'https://cdn.example.com/ana.webp' },
      ],
    };
    chatIdentityMap.ingestChats([chatWithAvatar], Date.now());
    chatIdentityMap.ingestMessages('chat-a', [
      { id: 'm-a1', chat_id: 'chat-a', sender_id: 'u-me', sender: me, content: 'Hola Ana', created_at: '2026-12-01T10:00:00Z' },
    ], 'replace', Date.now(), true, false);
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [] } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chats']}>
          <ChatsView />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const inboxEl = container.querySelector('[data-mobile-chat-inbox="true"]') as HTMLElement;
    const inboxHost = inboxEl.parentElement as HTMLElement;
    const avatarBefore = inboxEl.querySelector('img[alt="ana"]') as HTMLImageElement;
    expect(avatarBefore).toBeTruthy();
    fireEvent.load(avatarBefore);

    // Open chat room -> inbox stays mounted (hidden/inert) instead of unmounting
    fireEvent.click(container.querySelector('[data-chat-card-id="chat-a"]')!);
    expect(container.querySelector('[data-mobile-chat-room="true"]')).toBeInTheDocument();
    expect(inboxHost.className).toContain('spa-view-inactive');
    expect(inboxHost.getAttribute('aria-hidden')).toBe('true');
    expect((inboxHost as any).inert).toBe(true);
    expect(inboxEl.querySelector('img[alt="ana"]')).toBe(avatarBefore);

    // Return back -> exact same DOM node & loaded avatar without skeleton
    fireEvent.click(screen.getByRole('button', { name: 'Volver atrás' }));
    expect(inboxHost.className).not.toContain('spa-view-inactive');
    expect(inboxHost.getAttribute('aria-hidden')).toBe('false');
    expect((inboxHost as any).inert).toBe(false);
    expect(container.querySelector('[data-mobile-chat-inbox="true"] img[alt="ana"]')).toBe(avatarBefore);
    expect(avatarBefore.closest('.oomfy-media-frame')?.getAttribute('aria-busy')).toBeNull();
  });

  it('resizes MobileChatRoom and adjusts scroll on both iOS (resizes-visual) and Android (resizes-content), restoring cleanly on blur', () => {
    mockMobileMedia(true);
    window.innerHeight = 800;

    let vvResize: (() => void) | null = null;
    const mockVv: any = {
      height: 800,
      offsetTop: 0,
      addEventListener: vi.fn((ev, cb) => { if (ev === 'resize') vvResize = cb; }),
      removeEventListener: vi.fn(),
    };
    (window as any).visualViewport = mockVv;

    let roCallback: (() => void) | null = null;
    const origRO = window.ResizeObserver;
    class MockRO {
      constructor(cb: ResizeObserverCallback) { roCallback = () => cb([], this as any); }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    (window as any).ResizeObserver = MockRO;

    let currentScrollY = 120;
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => currentScrollY);
    vi.spyOn(window, 'scrollTo').mockImplementation((arg: any, yArg?: number) => {
      currentScrollY = typeof arg === 'object' ? (arg.top ?? 0) : (yArg ?? 0);
    });

    chatIdentityMap.ingestMessages('chat-a', [
      { id: 'm-1', chat_id: 'chat-a', sender_id: 'u-ana', sender: { id: 'u-ana', username: 'ana', name: 'Ana' }, content: 'Msg 1', created_at: '2026-12-01T10:00:00Z' },
      { id: 'm-2', chat_id: 'chat-a', sender_id: 'u-me', sender: me, content: 'Msg 2', created_at: '2026-12-01T10:01:00Z' },
    ], 'replace', Date.now(), true, false);
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [] } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.useFakeTimers();
    try {
      const { container } = render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/chats?id=chat-a']}>
            <MobileChatRoom
              chatId="chat-a"
              fallbackChat={chatA}
              currentUserId="u-me"
              getOtherParticipant={() => ({ id: 'u-ana', username: 'ana', name: 'Ana' })}
              onBack={vi.fn()}
            />
          </MemoryRouter>
        </QueryClientProvider>
      );

      const room = container.querySelector('[data-mobile-chat-room="true"]') as HTMLElement;
      const scrollBox = container.querySelector('.chat-scroll-container') as HTMLDivElement;
      let clientH = 680;
      let scrollTopVal = 400;
      Object.defineProperty(scrollBox, 'clientHeight', { configurable: true, get: () => clientH });
      Object.defineProperty(scrollBox, 'scrollHeight', { configurable: true, get: () => 1200 });
      Object.defineProperty(scrollBox, 'scrollTop', {
        configurable: true,
        get: () => scrollTopVal,
        set: (v: number) => { scrollTopVal = v; },
      });
      act(() => { roCallback?.(); });

      // Open attach menu first; focusing textarea must close it so keyboard doesn't stack on top of menu
      fireEvent.click(screen.getByRole('button', { name: /Adjuntar emotes, GIFs o imágenes/i }));
      expect(screen.getByRole('tablist')).toBeInTheDocument();

      const textarea = screen.getByPlaceholderText('Escribe un mensaje...');
      act(() => {
        textarea.focus();
        textarea.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        // iOS resizes-visual: innerHeight stays 800, visualViewport shrinks to 460 with offsetTop 20
        mockVv.height = 460;
        mockVv.offsetTop = 20;
        clientH = 340;
        vvResize?.();
        roCallback?.();
      });

      expect(screen.queryByRole('tablist')).toBeNull();
      expect(room.getAttribute('data-keyboard-open')).toBe('true');
      expect(room.style.top).toBe('20px');
      expect(room.style.height).toBe('460px');
      expect(scrollTopVal).toBe(1200);

      // Blur -> restores full viewport & resets window scrollY
      act(() => {
        textarea.blur();
        textarea.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        mockVv.height = 800;
        mockVv.offsetTop = 0;
        clientH = 680;
        vvResize?.();
        roCallback?.();
        vi.advanceTimersByTime(150);
      });

      expect(room.getAttribute('data-keyboard-open')).toBe('false');
      expect(room.style.top).toBe('0px');
      expect(room.style.bottom).toBe('0px');
      expect(room.style.height).toBe('auto');
      expect(currentScrollY).toBe(0);

      // Android resizes-content: both innerHeight and visualViewport.height shrink together to 480
      act(() => {
        textarea.focus();
        textarea.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        window.innerHeight = 480;
        mockVv.height = 480;
        mockVv.offsetTop = 0;
        vvResize?.();
      });
      expect(room.getAttribute('data-keyboard-open')).toBe('true');

      // Android hardware back dismisses keyboard without blur
      act(() => {
        window.innerHeight = 800;
        mockVv.height = 800;
        vvResize?.();
      });
      expect(room.getAttribute('data-keyboard-open')).toBe('false');
    } finally {
      vi.useRealTimers();
      (window as any).ResizeObserver = origRO;
    }
  });

  it('guards IME composition in MobileChatComposer and displays lock banner when can_message is false', async () => {
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [] } as any);
    vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);
    const onSend = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <MobileChatComposer
          replyingTo={null}
          isKeyboardOpen={false}
          onCancelReply={vi.fn()}
          onSendMessage={onSend}
          onTyping={vi.fn()}
        />
      </QueryClientProvider>
    );

    const textarea = screen.getByPlaceholderText('Escribe un mensaje...');
    fireEvent.change(textarea, { target: { value: 'にほん' } });
    fireEvent.keyDown(textarea, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(textarea, { key: 'Enter', keyCode: 229 });
    expect(onSend).not.toHaveBeenCalled();

    rerender(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <MobileChatRoom
            chatId="chat-locked"
            fallbackChat={{ ...chatA, id: 'chat-locked', can_message: false, cannot_message_reason: 'Solo seguidores pueden escribir.' }}
            currentUserId="u-me"
            getOtherParticipant={() => ({ id: 'u-ana', username: 'ana', name: 'Ana' })}
            onBack={vi.fn()}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText('Solo seguidores pueden escribir.')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Escribe un mensaje...')).toBeNull();
  });

  it('blurs focused chat input and snaps MobileBottomNav cleanly on BOTH exiting to inbox and navigating directly to another route', () => {
    mockMobileMedia(true);
    window.innerHeight = 800;
    let vvResize: (() => void) | null = null;
    const mockVv: any = {
      height: 460,
      offsetTop: 20,
      addEventListener: vi.fn((ev, cb) => { if (ev === 'resize') vvResize = cb; }),
      removeEventListener: vi.fn(),
    };
    (window as any).visualViewport = mockVv;

    let currentScrollY = 140;
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => currentScrollY);
    vi.spyOn(window, 'scrollTo').mockImplementation((arg: any, yArg?: number) => {
      currentScrollY = typeof arg === 'object' ? (arg.top ?? 0) : (yArg ?? 0);
    });

    chatIdentityMap.ingestChats([chatA], Date.now());
    chatIdentityMap.ingestMessages('chat-a', [
      { id: 'm-a1', chat_id: 'chat-a', sender_id: 'u-me', sender: me, content: 'Hola Ana', created_at: '2026-12-01T10:00:00Z' },
    ], 'replace', Date.now(), true, false);
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [] } as any);
    vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.useFakeTimers();
    try {
      const { container } = render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/chats?id=chat-a']}>
            <Routes>
              <Route path="/chats" element={<ChatsView />} />
              <Route path="/:username" element={<div data-testid="profile-route">Perfil Ana</div>} />
            </Routes>
            <MobileBottomNav />
          </MemoryRouter>
        </QueryClientProvider>
      );

      // (A) Focus textarea inside MobileChatRoom -> tap Back to inbox while still focused
      const textareaA = screen.getByPlaceholderText('Escribe un mensaje...');
      act(() => {
        textareaA.focus();
        textareaA.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      });
      expect(document.activeElement).toBe(textareaA);

      act(() => {
        fireEvent.click(screen.getByRole('button', { name: 'Volver atrás' }));
      });
      act(() => {
        mockVv.height = 800;
        mockVv.offsetTop = 0;
        vvResize?.();
        vi.advanceTimersByTime(600);
      });

      const navAfterBack = screen.getByRole('navigation', { name: 'Navegación móvil' });
      expect(navAfterBack.style.bottom).toBe('0px');
      expect(document.body.classList.contains('mobile-chat-room-open')).toBe(false);
      expect(useUIStore.getState().isMobileChatRoomOpen).toBe(false);
      expect(currentScrollY).toBe(0);

      // (B) Re-enter chat room, focus textarea, then navigate directly to /:username (avatar click)
      fireEvent.click(container.querySelector('[data-chat-card-id="chat-a"]')!);
      const textareaB = screen.getByPlaceholderText('Escribe un mensaje...');
      act(() => {
        mockVv.height = 460;
        mockVv.offsetTop = 20;
        textareaB.focus();
        textareaB.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      });
      expect(document.activeElement).toBe(textareaB);

      act(() => {
        const room = container.querySelector('[data-mobile-chat-room="true"]') as HTMLElement;
        fireEvent.click(within(room).getByText('AN'));
      });
      act(() => {
        mockVv.height = 800;
        mockVv.offsetTop = 0;
        vvResize?.();
        vi.advanceTimersByTime(600);
      });

      expect(screen.getByTestId('profile-route')).toBeInTheDocument();
      const navAfterDirectNav = screen.getByRole('navigation', { name: 'Navegación móvil' });
      expect(navAfterDirectNav.style.bottom).toBe('0px');
      expect(document.body.classList.contains('mobile-chat-room-open')).toBe(false);
      expect(document.documentElement.classList.contains('mobile-chat-room-open')).toBe(false);
      expect(useUIStore.getState().isMobileChatRoomOpen).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('locks iOS standalone PWA MobileChatRoom height, prevents chrome touchmove panning, and blurs input on header avatar navigation', () => {
    const origStandalone = Object.getOwnPropertyDescriptor(window.navigator, 'standalone');
    Object.defineProperty(window.navigator, 'standalone', { configurable: true, value: true });
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('display-mode: standalone') || query.includes('max-width: 767px') || query.includes('max-width: 768px'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as any;

    window.innerHeight = 844;
    let vvResize: (() => void) | null = null;
    const mockVv: any = {
      height: 750,
      offsetTop: 0,
      addEventListener: vi.fn((ev, cb) => { if (ev === 'resize') vvResize = cb; }),
      removeEventListener: vi.fn(),
    };
    (window as any).visualViewport = mockVv;

    chatIdentityMap.ingestMessages('chat-a', [
      { id: 'm-1', chat_id: 'chat-a', sender_id: 'u-ana', sender: { id: 'u-ana', username: 'ana', name: 'Ana' }, content: 'Hola PWA', created_at: '2026-12-01T10:00:00Z' },
    ], 'replace', Date.now(), true, false);
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [] } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.useFakeTimers();
    try {
      const { container } = render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/chats?id=chat-a']}>
            <Routes>
              <Route
                path="/chats"
                element={
                  <MobileChatRoom
                    chatId="chat-a"
                    fallbackChat={chatA}
                    currentUserId="u-me"
                    getOtherParticipant={() => ({ id: 'u-ana', username: 'ana', name: 'Ana' })}
                    onBack={vi.fn()}
                  />
                }
              />
              <Route path="/:username" element={<div data-testid="avatar-nav-profile">Perfil</div>} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      );

      const room = container.querySelector('[data-mobile-chat-room="true"]') as HTMLElement;
      const textarea = screen.getByPlaceholderText('Escribe un mensaje...');

      // On initial mount (before focusing input), even if visualViewport.height under-reports safe areas (750 vs 844),
      // MobileChatRoom stays pinned edge-to-edge (top: 0px; bottom: 0px; height: auto) with keyboard closed
      expect(room.getAttribute('data-keyboard-open')).toBe('false');
      expect(room.style.top).toBe('0px');
      expect(room.style.bottom).toBe('0px');
      expect(room.style.height).toBe('auto');

      // Focus -> shrinks to keyboard visualViewport
      act(() => {
        textarea.focus();
        textarea.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        mockVv.height = 504;
        mockVv.offsetTop = 18;
        vvResize?.();
      });
      expect(room.getAttribute('data-keyboard-open')).toBe('true');
      expect(room.style.height).toBe('504px');
      expect(room.style.top).toBe('18px');

      // Blur -> standalone restores edge-to-edge inset-0 box (top: 0px; bottom: 0px; height: auto)
      act(() => {
        textarea.blur();
        textarea.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        mockVv.height = 844;
        mockVv.offsetTop = 0;
        vvResize?.();
        vi.advanceTimersByTime(300);
      });
      expect(room.getAttribute('data-keyboard-open')).toBe('false');
      expect(room.style.height).toBe('auto');
      expect(room.style.bottom).toBe('0px');
      expect(room.style.top).toBe('0px');

      // Touchmove on header chrome calls preventDefault(), inside chat scroller does not
      const header = room.querySelector('header') as HTMLElement;
      const chromeTouch = new Event('touchmove', { bubbles: true, cancelable: true });
      header.dispatchEvent(chromeTouch);
      expect(chromeTouch.defaultPrevented).toBe(true);

      const scroller = room.querySelector('.chat-scroll-container') as HTMLElement;
      const listTouch = new Event('touchmove', { bubbles: true, cancelable: true });
      scroller.dispatchEvent(listTouch);
      expect(listTouch.defaultPrevented).toBe(false);

      // Clicking avatar in header blurs active textarea immediately before route navigation
      act(() => {
        textarea.focus();
      });
      expect(document.activeElement).toBe(textarea);

      fireEvent.click(screen.getByText('AN'));
      expect(document.activeElement).not.toBe(textarea);
      expect(screen.getByTestId('avatar-nav-profile')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
      if (origStandalone) Object.defineProperty(window.navigator, 'standalone', origStandalone);
      else delete (window.navigator as any).standalone;
    }
  });
});
