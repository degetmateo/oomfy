import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePullToRefresh } from './usePullToRefresh.js';

interface TouchPointSpec {
  identifier?: number;
  clientX: number;
  clientY: number;
}

function dispatchTouch(
  type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel',
  points: TouchPointSpec[] = [],
  options: {
    target?: EventTarget;
    changedTouches?: TouchPointSpec[];
  } = {}
) {
  const target = options.target ?? window;
  const evt = new Event(type, { cancelable: true, bubbles: true }) as unknown as TouchEvent;
  const fallbackChanged =
    type === 'touchend' || type === 'touchcancel' ? [] : points;
  Object.defineProperty(evt, 'touches', {
    value: type === 'touchend' || type === 'touchcancel' ? points : points,
  });
  Object.defineProperty(evt, 'changedTouches', {
    value: options.changedTouches ?? fallbackChanged,
  });
  target.dispatchEvent(evt);
  return evt;
}

describe('usePullToRefresh', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    Object.defineProperty(document.documentElement, 'scrollTop', { configurable: true, value: 0 });
    Object.defineProperty(document.body, 'scrollTop', { configurable: true, value: 0 });
    document.body.className = '';
    document.body.innerHTML = '';
    (window as any).visualViewport = { scale: 1, height: 800, offsetTop: 0 };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.className = '';
    document.body.innerHTML = '';
  });

  it('triggers onRefresh on downward swipe without re-registering listeners mid-gesture', async () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);
    const addSpy = vi.spyOn(window, 'addEventListener');
    const { result } = renderHook(() =>
      usePullToRefresh({
        onRefresh,
        threshold: 50,
        maxPull: 100,
        minRefreshDurationMs: 0,
        settleDurationMs: 0,
      })
    );

    const initialTouchMoveRegistrations = addSpy.mock.calls.filter(
      ([name]) => name === 'touchmove'
    ).length;

    act(() => {
      dispatchTouch('touchstart', [{ identifier: 1, clientX: 100, clientY: 20 }]);
      dispatchTouch('touchmove', [{ identifier: 1, clientX: 100, clientY: 60 }]);
      dispatchTouch('touchmove', [{ identifier: 1, clientX: 100, clientY: 160 }]);
    });

    expect(result.current.status).toBe('ready');
    expect(result.current.pullDistance).toBeGreaterThanOrEqual(50);
    expect(result.current.isReadyToRefresh).toBe(true);
    expect(result.current.isPulling).toBe(true);
    expect(
      addSpy.mock.calls.filter(([name]) => name === 'touchmove').length
    ).toBe(initialTouchMoveRegistrations);

    await act(async () => {
      dispatchTouch('touchend', [], {
        changedTouches: [{ identifier: 1, clientX: 100, clientY: 160 }],
      });
    });

    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(result.current.pullDistance).toBe(0);
    expect(result.current.isRefreshing).toBe(false);
    expect(result.current.status).toBe('idle');
  });

  it('enforces minRefreshDurationMs and transitions refreshing -> settling -> idle', async () => {
    vi.useFakeTimers();
    let resolveRefresh!: () => void;
    const onRefresh = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveRefresh = res;
        })
    );

    const { result } = renderHook(() =>
      usePullToRefresh({
        onRefresh,
        threshold: 50,
        maxPull: 100,
        minRefreshDurationMs: 300,
        settleDurationMs: 200,
      })
    );

    act(() => {
      dispatchTouch('touchstart', [{ identifier: 1, clientX: 50, clientY: 10 }]);
      dispatchTouch('touchmove', [{ identifier: 1, clientX: 50, clientY: 170 }]);
    });
    expect(result.current.status).toBe('ready');

    act(() => {
      dispatchTouch('touchend', [], {
        changedTouches: [{ identifier: 1, clientX: 50, clientY: 170 }],
      });
    });
    expect(result.current.status).toBe('refreshing');
    expect(result.current.isRefreshing).toBe(true);
    expect(result.current.pullDistance).toBe(50);

    await act(async () => {
      vi.advanceTimersByTime(100);
      resolveRefresh();
      await Promise.resolve();
    });

    // Still refreshing until minRefreshDurationMs (300ms) elapses
    expect(result.current.status).toBe('refreshing');

    await act(async () => {
      vi.advanceTimersByTime(200);
      await Promise.resolve();
    });
    expect(result.current.status).toBe('settling');
    expect(result.current.pullDistance).toBe(0);

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current.status).toBe('idle');
  });

  it('ignores horizontal and diagonal swipes without calling preventDefault', () => {
    const onRefresh = vi.fn();
    const { result } = renderHook(() => usePullToRefresh({ onRefresh }));

    let moveEvt1!: TouchEvent;
    let moveEvt2!: TouchEvent;
    act(() => {
      dispatchTouch('touchstart', [{ identifier: 1, clientX: 50, clientY: 100 }]);
      moveEvt1 = dispatchTouch('touchmove', [{ identifier: 1, clientX: 120, clientY: 110 }]);
      moveEvt2 = dispatchTouch('touchmove', [{ identifier: 1, clientX: 150, clientY: 200 }]);
      dispatchTouch('touchend');
    });

    expect(moveEvt1.defaultPrevented).toBe(false);
    expect(moveEvt2.defaultPrevented).toBe(false);
    expect(result.current.status).toBe('idle');
    expect(result.current.pullDistance).toBe(0);
    expect(onRefresh).not.toHaveBeenCalled();

    // Diagonal swipe (dx = 12, dy = 14 -> |dx| >= dy * 0.67)
    let diagEvt!: TouchEvent;
    act(() => {
      dispatchTouch('touchstart', [{ identifier: 2, clientX: 50, clientY: 100 }]);
      diagEvt = dispatchTouch('touchmove', [{ identifier: 2, clientX: 62, clientY: 114 }]);
      dispatchTouch('touchmove', [{ identifier: 2, clientX: 70, clientY: 220 }]);
      dispatchTouch('touchend');
    });

    expect(diagEvt.defaultPrevented).toBe(false);
    expect(result.current.status).toBe('idle');
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('disarms immediately on upward swipe (normal scroll) without preventDefault', () => {
    const onRefresh = vi.fn();
    const { result } = renderHook(() => usePullToRefresh({ onRefresh }));

    let upEvt!: TouchEvent;
    let downAfterUpEvt!: TouchEvent;
    act(() => {
      dispatchTouch('touchstart', [{ identifier: 1, clientX: 100, clientY: 200 }]);
      upEvt = dispatchTouch('touchmove', [{ identifier: 1, clientX: 100, clientY: 190 }]);
      downAfterUpEvt = dispatchTouch('touchmove', [{ identifier: 1, clientX: 100, clientY: 320 }]);
      dispatchTouch('touchend');
    });

    expect(upEvt.defaultPrevented).toBe(false);
    expect(downAfterUpEvt.defaultPrevented).toBe(false);
    expect(result.current.status).toBe('idle');
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('handles multi-touch cleanly: adding a second finger cancels pull without jump, lifting untracked finger ignores', () => {
    const onRefresh = vi.fn();
    const { result } = renderHook(() =>
      usePullToRefresh({ onRefresh, threshold: 50, maxPull: 100, settleDurationMs: 0 })
    );

    act(() => {
      dispatchTouch('touchstart', [{ identifier: 1, clientX: 50, clientY: 20 }]);
      dispatchTouch('touchmove', [{ identifier: 1, clientX: 50, clientY: 120 }]);
    });
    expect(result.current.pullDistance).toBeGreaterThan(0);

    // Second finger touches -> touchmove with 2 touches cancels pull cleanly
    act(() => {
      dispatchTouch('touchmove', [
        { identifier: 1, clientX: 50, clientY: 120 },
        { identifier: 2, clientX: 200, clientY: 300 },
      ]);
    });
    expect(result.current.pullDistance).toBe(0);
    expect(result.current.status).toBe('idle');
    expect(onRefresh).not.toHaveBeenCalled();

    // Multi-touch touchstart resets active pull
    act(() => {
      dispatchTouch('touchstart', [{ identifier: 1, clientX: 50, clientY: 20 }]);
      dispatchTouch('touchmove', [{ identifier: 1, clientX: 50, clientY: 120 }]);
      dispatchTouch('touchstart', [
        { identifier: 1, clientX: 50, clientY: 120 },
        { identifier: 2, clientX: 150, clientY: 120 },
      ]);
    });
    expect(result.current.pullDistance).toBe(0);

    // Lifting an unrelated finger while tracked finger stays does not end gesture
    act(() => {
      dispatchTouch('touchstart', [{ identifier: 10, clientX: 50, clientY: 20 }]);
      dispatchTouch('touchmove', [{ identifier: 10, clientX: 50, clientY: 150 }]);
      dispatchTouch('touchend', [{ identifier: 10, clientX: 50, clientY: 150 }], {
        changedTouches: [{ identifier: 99, clientX: 200, clientY: 200 }],
      });
    });
    expect(result.current.pullDistance).toBeGreaterThan(0);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('cancels refresh if user pulls down and then pushes back up past origin before release', () => {
    const onRefresh = vi.fn();
    const { result } = renderHook(() =>
      usePullToRefresh({ onRefresh, threshold: 50, maxPull: 100, settleDurationMs: 0 })
    );

    act(() => {
      dispatchTouch('touchstart', [{ identifier: 1, clientX: 50, clientY: 100 }]);
      dispatchTouch('touchmove', [{ identifier: 1, clientX: 50, clientY: 240 }]);
    });
    expect(result.current.status).toBe('ready');

    act(() => {
      dispatchTouch('touchmove', [{ identifier: 1, clientX: 50, clientY: 95 }]);
    });
    expect(result.current.pullDistance).toBe(0);
    expect(result.current.status).toBe('pulling');

    act(() => {
      dispatchTouch('touchend', [], {
        changedTouches: [{ identifier: 1, clientX: 50, clientY: 95 }],
      });
    });
    expect(onRefresh).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
  });

  it('resets cleanly on touchcancel, window blur, visibilitychange hidden, and disabled mid-pull or mid-refresh', async () => {
    let resolveRefresh!: () => void;
    const onRefresh = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveRefresh = res;
        })
    );

    const { result, rerender } = renderHook(
      ({ disabled }: { disabled: boolean }) =>
        usePullToRefresh({
          onRefresh,
          disabled,
          threshold: 50,
          maxPull: 100,
          minRefreshDurationMs: 0,
          settleDurationMs: 0,
        }),
      { initialProps: { disabled: false } }
    );

    // 1. touchcancel
    act(() => {
      dispatchTouch('touchstart', [{ identifier: 1, clientX: 50, clientY: 10 }]);
      dispatchTouch('touchmove', [{ identifier: 1, clientX: 50, clientY: 120 }]);
    });
    expect(result.current.pullDistance).toBeGreaterThan(0);
    act(() => dispatchTouch('touchcancel'));
    expect(result.current.pullDistance).toBe(0);
    expect(result.current.status).toBe('idle');

    // 2. window blur
    act(() => {
      dispatchTouch('touchstart', [{ identifier: 2, clientX: 50, clientY: 10 }]);
      dispatchTouch('touchmove', [{ identifier: 2, clientX: 50, clientY: 120 }]);
      window.dispatchEvent(new Event('blur'));
    });
    expect(result.current.pullDistance).toBe(0);
    expect(result.current.status).toBe('idle');

    // 3. visibilitychange hidden
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    act(() => {
      dispatchTouch('touchstart', [{ identifier: 3, clientX: 50, clientY: 10 }]);
      dispatchTouch('touchmove', [{ identifier: 3, clientX: 50, clientY: 120 }]);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current.pullDistance).toBe(0);
    expect(result.current.status).toBe('idle');
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });

    // 4. disabled mid-pull
    act(() => {
      dispatchTouch('touchstart', [{ identifier: 4, clientX: 50, clientY: 10 }]);
      dispatchTouch('touchmove', [{ identifier: 4, clientX: 50, clientY: 120 }]);
    });
    expect(result.current.pullDistance).toBeGreaterThan(0);
    rerender({ disabled: true });
    expect(result.current.pullDistance).toBe(0);
    expect(result.current.status).toBe('idle');

    // 5. disabled mid-refresh + stale async resolution does not corrupt state
    rerender({ disabled: false });
    act(() => {
      dispatchTouch('touchstart', [{ identifier: 5, clientX: 50, clientY: 10 }]);
      dispatchTouch('touchmove', [{ identifier: 5, clientX: 50, clientY: 160 }]);
      dispatchTouch('touchend', [], {
        changedTouches: [{ identifier: 5, clientX: 50, clientY: 160 }],
      });
    });
    expect(result.current.isRefreshing).toBe(true);

    rerender({ disabled: true });
    expect(result.current.isRefreshing).toBe(false);
    expect(result.current.status).toBe('idle');

    await act(async () => {
      resolveRefresh();
      await Promise.resolve();
    });
    expect(result.current.isRefreshing).toBe(false);
    expect(result.current.status).toBe('idle');
  });

  it('recovers cleanly to idle when onRefresh rejects', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onRefresh = vi.fn().mockRejectedValue(new Error('network error'));
    const { result } = renderHook(() =>
      usePullToRefresh({
        onRefresh,
        threshold: 50,
        maxPull: 100,
        minRefreshDurationMs: 0,
        settleDurationMs: 0,
      })
    );

    act(() => {
      dispatchTouch('touchstart', [{ identifier: 1, clientX: 50, clientY: 10 }]);
      dispatchTouch('touchmove', [{ identifier: 1, clientX: 50, clientY: 160 }]);
    });

    await act(async () => {
      dispatchTouch('touchend', [], {
        changedTouches: [{ identifier: 1, clientX: 50, clientY: 160 }],
      });
    });

    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(result.current.isRefreshing).toBe(false);
    expect(result.current.pullDistance).toBe(0);
    expect(result.current.status).toBe('idle');
    consoleSpy.mockRestore();
  });

  it('respects scroll, zoom, keyboard, open modals, excluded elements, nested scrollers, and targetRef scoping', () => {
    const onRefresh = vi.fn();
    const container = document.createElement('div');
    const outside = document.createElement('div');
    const textarea = document.createElement('textarea');
    const noPullChild = document.createElement('div');
    noPullChild.setAttribute('data-no-pull-refresh', 'true');
    const nestedScroller = document.createElement('div');
    nestedScroller.style.overflowY = 'auto';
    Object.defineProperty(nestedScroller, 'scrollHeight', { configurable: true, value: 400 });
    Object.defineProperty(nestedScroller, 'clientHeight', { configurable: true, value: 100 });
    nestedScroller.scrollTop = 40;
    const nestedChild = document.createElement('span');
    nestedScroller.appendChild(nestedChild);

    container.appendChild(textarea);
    container.appendChild(noPullChild);
    container.appendChild(nestedScroller);
    document.body.appendChild(container);
    document.body.appendChild(outside);

    const targetRef = { current: container };
    const { result } = renderHook(() =>
      usePullToRefresh({ onRefresh, targetRef, settleDurationMs: 0 })
    );

    const tryPull = (target: EventTarget) => {
      act(() => {
        dispatchTouch('touchstart', [{ identifier: 1, clientX: 50, clientY: 10 }], { target });
        dispatchTouch('touchmove', [{ identifier: 1, clientX: 50, clientY: 150 }], { target });
        dispatchTouch('touchend', [], { target });
      });
    };

    // Outside container (targetRef scoping)
    tryPull(outside);
    expect(result.current.pullDistance).toBe(0);
    expect(onRefresh).not.toHaveBeenCalled();

    // scrollY > 1
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 12 });
    tryPull(container);
    expect(result.current.pullDistance).toBe(0);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });

    // visualViewport.scale > 1.02
    (window as any).visualViewport = { scale: 1.5 };
    tryPull(container);
    expect(result.current.pullDistance).toBe(0);
    (window as any).visualViewport = { scale: 1 };

    // keyboard-open
    document.body.classList.add('keyboard-open');
    tryPull(container);
    expect(result.current.pullDistance).toBe(0);
    document.body.classList.remove('keyboard-open');

    // Open modal (role="dialog" aria-modal="true" portaled to body)
    const modal = document.createElement('div');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    document.body.appendChild(modal);
    tryPull(container);
    expect(result.current.pullDistance).toBe(0);
    modal.remove();

    // Open native dialog[open]
    const nativeDialog = document.createElement('dialog');
    nativeDialog.setAttribute('open', '');
    document.body.appendChild(nativeDialog);
    tryPull(container);
    expect(result.current.pullDistance).toBe(0);
    nativeDialog.remove();

    // Excluded elements: textarea and data-no-pull-refresh
    tryPull(textarea);
    expect(result.current.pullDistance).toBe(0);
    tryPull(noPullChild);
    expect(result.current.pullDistance).toBe(0);

    // Nested scrolled container
    tryPull(nestedChild);
    expect(result.current.pullDistance).toBe(0);

    // Once nested scroller is at top, pull works inside container
    nestedScroller.scrollTop = 0;
    tryPull(nestedChild);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});
