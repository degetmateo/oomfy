import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, render, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useSwipeReply } from './useSwipeReply.js';
import { ChatMessageItem } from '../components/chat/ChatMessageItem.js';

function makeTouch(clientX: number, clientY: number, identifier = 0) {
  return { clientX, clientY, identifier } as unknown as React.Touch;
}

describe('useSwipeReply', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 390 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 844 });
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('commits onReply strictly on finger release after crossing threshold, never mid-slide', () => {
    const onReply = vi.fn();
    const { result } = renderHook(() => useSwipeReply(onReply));
    const target = document.createElement('div');

    act(() => {
      result.current.onTouchStart({ target, touches: [makeTouch(260, 300)] } as unknown as React.TouchEvent);
    });
    expect(result.current.isDragging).toBe(false);

    act(() => {
      result.current.onTouchMove({ touches: [makeTouch(180, 302)] } as unknown as React.TouchEvent);
    });
    expect(result.current.isDragging).toBe(true);
    expect(result.current.isTriggered).toBe(true);
    expect(result.current.offset).toBeGreaterThan(56);
    expect(onReply).not.toHaveBeenCalled();

    act(() => {
      result.current.onTouchEnd({ changedTouches: [makeTouch(180, 302)] } as unknown as React.TouchEvent);
    });
    expect(onReply).toHaveBeenCalledTimes(1);
    expect(result.current.offset).toBe(0);
    expect(result.current.isDragging).toBe(false);
    expect(result.current.isTriggered).toBe(false);
  });

  it('cancels reply when user slides back below threshold or past origin before release', () => {
    const onReply = vi.fn();
    const { result } = renderHook(() => useSwipeReply(onReply));
    const target = document.createElement('div');

    act(() => {
      result.current.onTouchStart({ target, touches: [makeTouch(260, 300)] } as unknown as React.TouchEvent);
      result.current.onTouchMove({ touches: [makeTouch(180, 300)] } as unknown as React.TouchEvent);
    });
    expect(result.current.isTriggered).toBe(true);

    act(() => {
      result.current.onTouchMove({ touches: [makeTouch(220, 300)] } as unknown as React.TouchEvent);
    });
    expect(result.current.isTriggered).toBe(false);
    expect(result.current.offset).toBe(40);

    act(() => {
      result.current.onTouchMove({ touches: [makeTouch(280, 300)] } as unknown as React.TouchEvent);
    });
    expect(result.current.offset).toBe(0);
    expect(result.current.isTriggered).toBe(false);

    act(() => {
      result.current.onTouchEnd({ changedTouches: [makeTouch(280, 300)] } as unknown as React.TouchEvent);
    });
    expect(onReply).not.toHaveBeenCalled();
  });

  it('ignores touches starting in the right or left Android system back-gesture edge zones', () => {
    const onReply = vi.fn();
    const { result } = renderHook(() => useSwipeReply(onReply));
    const target = document.createElement('div');

    // Right edge inward swipe (390px viewport -> x >= 346 is edge zone)
    act(() => {
      result.current.onTouchStart({ target, touches: [makeTouch(375, 400)] } as unknown as React.TouchEvent);
      result.current.onTouchMove({ touches: [makeTouch(250, 400)] } as unknown as React.TouchEvent);
      result.current.onTouchEnd({ changedTouches: [makeTouch(250, 400)] } as unknown as React.TouchEvent);
    });
    expect(onReply).not.toHaveBeenCalled();
    expect(result.current.offset).toBe(0);

    // Left edge inward swipe (x <= 44 is edge zone)
    act(() => {
      result.current.onTouchStart({ target, touches: [makeTouch(15, 400)] } as unknown as React.TouchEvent);
      result.current.onTouchMove({ touches: [makeTouch(150, 400)] } as unknown as React.TouchEvent);
      result.current.onTouchEnd({ changedTouches: [makeTouch(150, 400)] } as unknown as React.TouchEvent);
    });
    expect(onReply).not.toHaveBeenCalled();
  });

  it('resets cleanly on onTouchCancel without firing onReply even after 1000ms', () => {
    const onReply = vi.fn();
    const { result } = renderHook(() => useSwipeReply(onReply));
    const target = document.createElement('div');

    act(() => {
      result.current.onTouchStart({ target, touches: [makeTouch(250, 300)] } as unknown as React.TouchEvent);
      result.current.onTouchMove({ touches: [makeTouch(170, 300)] } as unknown as React.TouchEvent);
    });
    expect(result.current.isTriggered).toBe(true);

    act(() => {
      result.current.onTouchCancel();
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.offset).toBe(0);
    expect(result.current.isDragging).toBe(false);
    expect(result.current.isTriggered).toBe(false);
    expect(onReply).not.toHaveBeenCalled();
  });

  it('does not auto-trigger onReply during a long press without swiping', () => {
    const onReply = vi.fn();
    const { result } = renderHook(() => useSwipeReply(onReply));
    const target = document.createElement('div');

    act(() => {
      result.current.onTouchStart({ target, touches: [makeTouch(220, 300)] } as unknown as React.TouchEvent);
      vi.advanceTimersByTime(1000);
    });
    expect(onReply).not.toHaveBeenCalled();

    act(() => {
      result.current.onTouchEnd({ changedTouches: [makeTouch(220, 300)] } as unknown as React.TouchEvent);
    });
    expect(onReply).not.toHaveBeenCalled();
  });

  it('aborts active swipe on OS interruptions (popstate, blur, visibilitychange, visualViewport resize)', () => {
    const onReply = vi.fn();
    const { result } = renderHook(() => useSwipeReply(onReply));
    const target = document.createElement('div');

    const startSwipe = () => {
      act(() => {
        result.current.onTouchStart({ target, touches: [makeTouch(250, 300)] } as unknown as React.TouchEvent);
        result.current.onTouchMove({ touches: [makeTouch(170, 300)] } as unknown as React.TouchEvent);
      });
      expect(result.current.isTriggered).toBe(true);
    };

    // 1. popstate (browser/Android back navigation)
    startSwipe();
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
      result.current.onTouchEnd({ changedTouches: [makeTouch(170, 300)] } as unknown as React.TouchEvent);
    });
    expect(onReply).not.toHaveBeenCalled();

    // 2. window blur
    startSwipe();
    act(() => {
      window.dispatchEvent(new Event('blur'));
      result.current.onTouchEnd({ changedTouches: [makeTouch(170, 300)] } as unknown as React.TouchEvent);
    });
    expect(onReply).not.toHaveBeenCalled();

    // 3. document visibilitychange (hidden)
    startSwipe();
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      result.current.onTouchEnd({ changedTouches: [makeTouch(170, 300)] } as unknown as React.TouchEvent);
    });
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    expect(onReply).not.toHaveBeenCalled();

    // 4. visualViewport height jump (Android keyboard dismissed by back gesture)
    const vvListeners: Array<() => void> = [];
    let vvHeight = 500;
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: {
        get height() { return vvHeight; },
        addEventListener: (_ev: string, fn: () => void) => vvListeners.push(fn),
        removeEventListener: vi.fn(),
      },
    });
    startSwipe();
    vvHeight = 844;
    act(() => {
      vvListeners.forEach((fn) => fn());
      result.current.onTouchEnd({ changedTouches: [makeTouch(170, 300)] } as unknown as React.TouchEvent);
    });
    expect(onReply).not.toHaveBeenCalled();
  });

  it('ignores vertical scrolling, rightward swipes, multi-touch, and disabled state without triggering dragging', () => {
    const onReply = vi.fn();
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => useSwipeReply(onReply, { enabled }),
      { initialProps: { enabled: true } },
    );
    const target = document.createElement('div');

    // Vertical scroll locks out cleanly without setting isDragging
    act(() => {
      result.current.onTouchStart({ target, touches: [makeTouch(220, 300)] } as unknown as React.TouchEvent);
      result.current.onTouchMove({ touches: [makeTouch(212, 340)] } as unknown as React.TouchEvent);
    });
    expect(result.current.isDragging).toBe(false);
    expect(result.current.offset).toBe(0);

    // Rightward swipe is ignored
    act(() => {
      result.current.onTouchStart({ target, touches: [makeTouch(200, 300)] } as unknown as React.TouchEvent);
      result.current.onTouchMove({ touches: [makeTouch(260, 300)] } as unknown as React.TouchEvent);
      result.current.onTouchEnd({ changedTouches: [makeTouch(260, 300)] } as unknown as React.TouchEvent);
    });
    expect(onReply).not.toHaveBeenCalled();

    // Multi-touch aborts active swipe
    act(() => {
      result.current.onTouchStart({ target, touches: [makeTouch(250, 300, 1)] } as unknown as React.TouchEvent);
      result.current.onTouchMove({ touches: [makeTouch(170, 300, 1)] } as unknown as React.TouchEvent);
      result.current.onTouchMove({ touches: [makeTouch(170, 300, 1), makeTouch(100, 320, 2)] } as unknown as React.TouchEvent);
      result.current.onTouchEnd({ changedTouches: [makeTouch(170, 300, 1)] } as unknown as React.TouchEvent);
    });
    expect(onReply).not.toHaveBeenCalled();

    // Disabled hook ignores swipes
    rerender({ enabled: false });
    act(() => {
      result.current.onTouchStart({ target, touches: [makeTouch(260, 300)] } as unknown as React.TouchEvent);
      result.current.onTouchMove({ touches: [makeTouch(160, 300)] } as unknown as React.TouchEvent);
      result.current.onTouchEnd({ changedTouches: [makeTouch(160, 300)] } as unknown as React.TouchEvent);
    });
    expect(onReply).not.toHaveBeenCalled();
  });

  it('integrates with ChatMessageItem: blocks right-edge back swipes, commits center swipe on release, and skips sending/error messages', () => {
    const onReply = vi.fn();
    const msg = {
      id: 'm-1',
      content: 'Hola mundo',
      sender_id: 'u-1',
      sender: { id: 'u-1', username: 'alice', name: 'Alice' },
      created_at: new Date('2026-12-17T12:00:00Z').toISOString(),
    };

    const { container, rerender } = render(
      <MemoryRouter>
        <ChatMessageItem message={msg} onReply={onReply} />
      </MemoryRouter>,
    );
    const row = container.querySelector('[data-message-id="m-1"]') as HTMLElement;

    // Edge back gesture from right edge does not reply
    fireEvent.touchStart(row, { touches: [{ clientX: 378, clientY: 200, identifier: 1 }] });
    fireEvent.touchMove(row, { touches: [{ clientX: 250, clientY: 200, identifier: 1 }] });
    fireEvent.touchEnd(row, { changedTouches: [{ clientX: 250, clientY: 200, identifier: 1 }] });
    expect(onReply).not.toHaveBeenCalled();

    // Center swipe only triggers on touchEnd
    fireEvent.touchStart(row, { touches: [{ clientX: 260, clientY: 200, identifier: 2 }] });
    fireEvent.touchMove(row, { touches: [{ clientX: 180, clientY: 200, identifier: 2 }] });
    expect(onReply).not.toHaveBeenCalled();
    fireEvent.touchEnd(row, { changedTouches: [{ clientX: 180, clientY: 200, identifier: 2 }] });
    expect(onReply).toHaveBeenCalledWith(msg);

    // Sending message cannot be swiped to reply
    onReply.mockClear();
    rerender(
      <MemoryRouter>
        <ChatMessageItem message={{ ...msg, deliveryState: 'sending' }} onReply={onReply} />
      </MemoryRouter>,
    );
    fireEvent.touchStart(row, { touches: [{ clientX: 260, clientY: 200, identifier: 3 }] });
    fireEvent.touchMove(row, { touches: [{ clientX: 160, clientY: 200, identifier: 3 }] });
    fireEvent.touchEnd(row, { changedTouches: [{ clientX: 160, clientY: 200, identifier: 3 }] });
    expect(onReply).not.toHaveBeenCalled();
  });
});
