import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useVirtualKeyboard } from '../src/hooks/useVirtualKeyboard.js';
import { MobileFloatingButton } from '../src/components/layout/MobileFloatingButton.js';
import { useAuthStore } from '../src/stores/authStore.js';

describe('Mobile Viewport & Keyboard Layout Adaptation', () => {
  beforeEach(() => {
    document.body.className = '';
    vi.restoreAllMocks();
  });

  afterEach(() => {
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
});

