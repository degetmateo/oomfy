import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useVirtualKeyboard } from '../src/hooks/useVirtualKeyboard.js';
import { MobileFloatingButton } from '../src/components/layout/MobileFloatingButton.js';
import { MobileBottomNav } from '../src/components/layout/MobileBottomNav.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useUIStore } from '../src/stores/uiStore.js';
import { scheduleMobileBottomNavRecovery, snapMobileBottomNav } from '../src/utils/mobileViewportReset.js';

describe('Mobile Viewport & Keyboard Layout Adaptation', () => {
  const origMatchMedia = window.matchMedia;

  beforeEach(() => {
    document.body.className = '';
    vi.restoreAllMocks();
  });

  afterEach(() => {
    window.matchMedia = origMatchMedia;
    document.body.className = '';
  });

  it('adds and removes keyboard-open class on focusin and focusout when on mobile', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true } as any);
    renderHook(() => useVirtualKeyboard());

    const input = document.createElement('input');
    document.body.appendChild(input);

    act(() => {
      input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(document.body.classList.contains('keyboard-open')).toBe(true);

    vi.useFakeTimers();
    act(() => {
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      vi.advanceTimersByTime(150);
    });
    expect(document.body.classList.contains('keyboard-open')).toBe(false);
    vi.useRealTimers();

    input.remove();
  });

  it('renders MobileFloatingButton with mobile-keyboard-hide class', () => {
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u1', username: 'alice', role: 'member', name: 'Alice' } as any,
    });

    const { container } = render(
      <MemoryRouter initialEntries={['/']}>
        <MobileFloatingButton />
      </MemoryRouter>
    );

    const btn = container.querySelector('button');
    expect(btn).toBeTruthy();
    expect(btn?.classList.contains('mobile-keyboard-hide')).toBe(true);
  });

  it('updates --keyboard-inset-bottom dynamically when visualViewport shrinks', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true } as any);
    window.innerHeight = 800;

    let resizeCallback: (() => void) | null = null;
    const mockViewport: any = {
      height: 800,
      offsetTop: 0,
      addEventListener: vi.fn((event, cb) => {
        if (event === 'resize') resizeCallback = cb;
      }),
      removeEventListener: vi.fn(),
    };
    (window as any).visualViewport = mockViewport;

    const { unmount } = renderHook(() => useVirtualKeyboard());

    act(() => {
      mockViewport.height = 480; // 320px keyboard
      resizeCallback?.();
    });

    expect(document.documentElement.style.getPropertyValue('--keyboard-inset-bottom')).toBe('320px');
    expect(document.body.classList.contains('keyboard-open')).toBe(true);

    act(() => {
      mockViewport.height = 800; // keyboard closed
      resizeCallback?.();
    });

    expect(document.documentElement.style.getPropertyValue('--keyboard-inset-bottom')).toBe('0px');
    unmount();
  });

  it('ignores intermediate keyboard-closing resize events after focusout and resets locked chat scroll', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true } as any);
    window.innerHeight = 800;

    let resizeCallback: (() => void) | null = null;
    const mockViewport: any = {
      height: 800,
      offsetTop: 0,
      addEventListener: vi.fn((event, cb) => {
        if (event === 'resize') resizeCallback = cb;
      }),
      removeEventListener: vi.fn(),
    };
    (window as any).visualViewport = mockViewport;

    const chatPane = document.createElement('div');
    chatPane.className = 'mobile-chat-container';
    const textarea = document.createElement('textarea');
    chatPane.appendChild(textarea);
    document.body.appendChild(chatPane);

    let currentScrollY = 180;
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => currentScrollY);
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation((arg: any, yArg?: number) => {
      currentScrollY = typeof arg === 'object' ? (arg.top ?? 0) : (yArg ?? 0);
    });

    vi.useFakeTimers();
    const { unmount } = renderHook(() => useVirtualKeyboard());

    act(() => {
      textarea.focus();
      textarea.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      mockViewport.height = 480;
      mockViewport.offsetTop = 24;
      resizeCallback?.();
    });

    expect(document.documentElement.style.getPropertyValue('--keyboard-inset-bottom')).toBe('296px');
    expect(document.documentElement.style.getPropertyValue('--keyboard-offset-top')).toBe('24px');
    expect(document.body.classList.contains('keyboard-open')).toBe(true);

    act(() => {
      textarea.blur();
      textarea.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      vi.advanceTimersByTime(110);
      // Intermediate animation frame while keyboard is still sliding down
      mockViewport.height = 600;
      mockViewport.offsetTop = 0;
      resizeCallback?.();
    });

    expect(document.documentElement.style.getPropertyValue('--keyboard-inset-bottom')).toBe('0px');
    expect(document.documentElement.style.getPropertyValue('--keyboard-offset-top')).toBe('0px');
    expect(document.body.classList.contains('keyboard-open')).toBe(false);
    expect(scrollToSpy).toHaveBeenCalled();
    expect(currentScrollY).toBe(0);

    act(() => {
      mockViewport.height = 800;
      resizeCallback?.();
      vi.advanceTimersByTime(700);
    });

    expect(document.documentElement.style.getPropertyValue('--keyboard-inset-bottom')).toBe('0px');
    expect(document.body.classList.contains('keyboard-open')).toBe(false);

    vi.useRealTimers();
    unmount();
    chatPane.remove();
  });

  it('removes keyboard-open when virtual keyboard is dismissed via back button while textarea keeps focus', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true } as any);
    window.innerHeight = 800;

    let resizeCallback: (() => void) | null = null;
    const mockViewport: any = {
      height: 800,
      offsetTop: 0,
      addEventListener: vi.fn((event, cb) => {
        if (event === 'resize') resizeCallback = cb;
      }),
      removeEventListener: vi.fn(),
    };
    (window as any).visualViewport = mockViewport;

    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);

    const { unmount } = renderHook(() => useVirtualKeyboard());

    act(() => {
      textarea.focus();
      textarea.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      mockViewport.height = 480;
      resizeCallback?.();
    });
    expect(document.body.classList.contains('keyboard-open')).toBe(true);

    act(() => {
      // Android hardware/gesture back dismisses keyboard without blurring textarea
      mockViewport.height = 800;
      resizeCallback?.();
    });

    expect(document.documentElement.style.getPropertyValue('--keyboard-inset-bottom')).toBe('0px');
    expect(document.body.classList.contains('keyboard-open')).toBe(false);

    unmount();
    textarea.remove();
  });

  it('uses interactive-widget=resizes-content in index.html and hardens MobileBottomNav against vertical stretch', () => {
    const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
    expect(html).toContain('interactive-widget=resizes-content');
    expect(html).not.toContain('interactive-widget=overlays-content');

    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf-8');
    const bottomNavBlock = css.match(/\.mobile-bottom-nav\s*\{[^}]*\}/)?.[0] || '';
    expect(bottomNavBlock).toContain('top: auto;');
    expect(bottomNavBlock).toContain('max-height: calc(5.5rem + env(safe-area-inset-bottom, 0px));');
    expect(bottomNavBlock).not.toContain('transform: translate3d(0, 0, 0);');

    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u1', username: 'alice', role: 'member', name: 'Alice' } as any,
    });
    useUIStore.setState({ isMobileChatRoomOpen: false });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chats']}>
          <MobileBottomNav />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const nav = screen.getByRole('navigation', { name: 'Navegación móvil' });
    expect(nav.className).toContain('items-center');
    expect(nav.className).not.toContain('items-stretch');

    act(() => {
      useUIStore.getState().setMobileChatRoomOpen(true);
    });
    expect(screen.queryByRole('navigation', { name: 'Navegación móvil' })).toBeNull();

    act(() => {
      useUIStore.getState().setMobileChatRoomOpen(false);
    });
    expect(screen.getByRole('navigation', { name: 'Navegación móvil' })).toBeInTheDocument();
  });

  it('snaps MobileBottomNav back to bottom: 0px and clears keyboard/room classes via mobileViewportReset', () => {
    window.innerHeight = 800;
    const mockVv: any = {
      height: 800,
      offsetTop: 24,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    (window as any).visualViewport = mockVv;

    const nav = document.createElement('nav');
    nav.className = 'mobile-bottom-nav';
    nav.style.bottom = '320px';
    document.body.appendChild(nav);
    document.body.classList.add('keyboard-open', 'mobile-chat-room-open');
    document.documentElement.classList.add('mobile-chat-room-open');
    document.documentElement.style.setProperty('--keyboard-inset-bottom', '320px');

    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    vi.useFakeTimers();

    const cancel = scheduleMobileBottomNavRecovery({ navEl: nav, resetScrollTop: false });
    vi.advanceTimersByTime(600);

    expect(nav.style.bottom).toBe('0px');
    expect(nav.style.transform).toBe('');
    expect(document.body.classList.contains('keyboard-open')).toBe(false);
    expect(document.body.classList.contains('mobile-chat-room-open')).toBe(false);
    expect(document.documentElement.classList.contains('mobile-chat-room-open')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--keyboard-inset-bottom')).toBe('0px');
    expect(scrollToSpy).toHaveBeenCalled();

    snapMobileBottomNav(nav, false);
    expect(nav.style.bottom).toBe('0px');

    cancel();
    vi.useRealTimers();
    nav.remove();
  });

  it('uses 100vh instead of 100dvh in standalone/fullscreen media queries for .app-chats-shell and .mobile-chat-room', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf-8');
    expect(css).toContain('.app-chats-shell');
    expect(css).toContain('@media (display-mode: standalone), (display-mode: fullscreen)');
    const standaloneBlock =
      css.match(/@media \(display-mode: standalone\), \(display-mode: fullscreen\)\s*\{[\s\S]*?\n\}/)?.[0] || '';
    expect(standaloneBlock).toContain('.app-chats-shell');
    expect(standaloneBlock).toContain('height: 100vh;');
    expect(standaloneBlock).toContain('.mobile-chat-room');
  });

  it('includes opaque #oomfy-pwa-top-bar shield and theme-safe status bar meta tags for iOS PWA', () => {
    const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
    expect(html).toContain('<meta name="apple-mobile-web-app-status-bar-style" content="default" />');
    expect(html).toContain('<meta name="color-scheme" content="dark light" />');
    expect(html).toContain('<div id="oomfy-pwa-top-bar" aria-hidden="true"></div>');

    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf-8');
    expect(css).toMatch(/html,\s*body\s*\{[^}]*background-color:\s*rgb\(var\(--oomfy-bg\)\);/);
    expect(css).toMatch(/#oomfy-pwa-top-bar\s*\{[^}]*width:\s*100%;/);
    expect(css).toMatch(/#oomfy-pwa-top-bar\s*\{[^}]*height:\s*env\(safe-area-inset-top,\s*0px\);/);
    expect(css).toContain(':root[data-dark-overlay] #oomfy-pwa-top-bar');
  });

  it('recovers lifted MobileBottomNav in iOS standalone PWA with non-noop scroll nudge, #root reflow, and scroller preservation', () => {
    const origStandalone = Object.getOwnPropertyDescriptor(window.navigator, 'standalone');
    Object.defineProperty(window.navigator, 'standalone', { configurable: true, value: true });
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('display-mode: standalone') || query.includes('max-width: 767px'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })) as any;

    window.innerHeight = 844;
    const listeners: Record<string, Array<() => void>> = {};
    const mockVv: any = {
      height: 844,
      offsetTop: 0,
      addEventListener: vi.fn((ev: string, cb: () => void) => {
        (listeners[ev] ||= []).push(cb);
      }),
      removeEventListener: vi.fn(),
    };
    (window as any).visualViewport = mockVv;

    const rootEl = document.createElement('div');
    rootEl.id = 'root';
    const scroller = document.createElement('div');
    scroller.className = 'chat-scroll-container';
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 500 });
    let scrollerTop = 320;
    Object.defineProperty(scroller, 'scrollTop', {
      configurable: true,
      get: () => scrollerTop,
      set: (v: number) => { scrollerTop = v; },
    });
    rootEl.appendChild(scroller);
    document.body.appendChild(rootEl);

    const displayDuringReflow: string[] = [];
    vi.spyOn(rootEl, 'offsetHeight', 'get').mockImplementation(() => {
      displayDuringReflow.push(rootEl.style.display);
      return 844;
    });

    const scrollPositions: number[] = [];
    let currentScrollY = 0;
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => currentScrollY);
    vi.spyOn(window, 'scrollTo').mockImplementation((arg: any, yArg?: number) => {
      const next = typeof arg === 'object' ? (arg.top ?? 0) : (yArg ?? 0);
      currentScrollY = next;
      scrollPositions.push(next);
    });

    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u1', username: 'alice', role: 'member', name: 'Alice' } as any,
    });
    useUIStore.setState({ isMobileChatRoomOpen: false });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.useFakeTimers();
    try {
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/chats']}>
            <MobileBottomNav />
          </MemoryRouter>
        </QueryClientProvider>
      );

      const nav = screen.getByRole('navigation', { name: 'Navegación móvil' });
      vi.spyOn(nav, 'getBoundingClientRect').mockReturnValue({
        bottom: 480,
        height: 64,
        top: 416,
        left: 0,
        right: 390,
        width: 390,
        x: 0,
        y: 416,
        toJSON: () => ({}),
      } as DOMRect);

      // Even when window.scrollY === 0, visualViewport scroll self-heals via nudge + #root reflow
      act(() => {
        vi.advanceTimersByTime(350);
        for (const cb of listeners['scroll'] || []) cb();
      });

      expect(scrollPositions).toContain(1);
      expect(scrollPositions[scrollPositions.length - 1]).toBe(0);
      expect(currentScrollY).toBe(0);
      expect(displayDuringReflow).toContain('none');
      expect(rootEl.style.display).toBe('');
      expect(scroller.scrollTop).toBe(320);
      expect(nav.style.bottom).toBe('0px');
    } finally {
      vi.useRealTimers();
      rootEl.remove();
      if (origStandalone) Object.defineProperty(window.navigator, 'standalone', origStandalone);
      else delete (window.navigator as any).standalone;
    }
  });
});

