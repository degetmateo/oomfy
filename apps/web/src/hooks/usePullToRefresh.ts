import { useState, useRef, useEffect, type RefObject } from 'react';

export type PullToRefreshStatus = 'idle' | 'pulling' | 'ready' | 'refreshing' | 'settling';

export interface UsePullToRefreshOptions {
  onRefresh?: () => Promise<unknown> | void;
  threshold?: number;
  maxPull?: number;
  disabled?: boolean;
  targetRef?: RefObject<HTMLElement | null>;
  minRefreshDurationMs?: number;
  settleDurationMs?: number;
}

type InternalPhase = 'idle' | 'armed' | 'pulling' | 'refreshing' | 'settling';

const EXCLUDED_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"], dialog[open], [data-no-pull-refresh="true"], .bookmark-drag-handle';

function getWindowScrollTop(): number {
  if (typeof window === 'undefined') return 0;
  return Math.max(
    window.scrollY || 0,
    document.documentElement?.scrollTop || 0,
    document.body?.scrollTop || 0
  );
}

function hasOpenModal(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.querySelector(
      'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]'
    )
  );
}

function isExcludedTarget(target: EventTarget | null, boundary: HTMLElement | null): boolean {
  if (typeof Element === 'undefined' || typeof Node === 'undefined') return false;
  const el =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;
  if (!el) return false;

  if (el.closest(EXCLUDED_SELECTOR)) return true;

  const openPopover = el.closest('[popover]');
  if (openPopover) {
    try {
      if (openPopover.matches(':popover-open')) return true;
    } catch {
      // Fallback for environments without :popover-open selector support (e.g. jsdom)
      if (openPopover.getAttribute('popover') !== null) return true;
    }
  }

  let cur: Element | null = el;
  while (
    cur &&
    cur !== boundary &&
    cur !== document.body &&
    cur !== document.documentElement
  ) {
    if (cur.scrollTop > 0) return true;
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const style = window.getComputedStyle(cur);
      if (style.touchAction === 'none') return true;
      const overflowY = style.overflowY;
      if (
        (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
        cur.scrollHeight > cur.clientHeight + 1 &&
        cur.scrollTop > 0
      ) {
        return true;
      }
    }
    cur = cur.parentElement;
  }

  return false;
}

function findTrackedTouch(
  list: TouchList | undefined,
  touchId: number | null
): Touch | null {
  if (!list || list.length === 0) return null;
  if (touchId === null) return list[0];
  for (let i = 0; i < list.length; i++) {
    if (list[i].identifier === touchId) return list[i];
  }
  if (typeof list[0].identifier !== 'number') return list[0];
  return null;
}

function applyResistance(rawDy: number, maxPull: number): number {
  if (rawDy <= 0 || maxPull <= 0) return 0;
  return Math.round(maxPull * (1 - Math.exp(-rawDy / (maxPull * 1.25))) * 2) / 2;
}

/**
 * Mobile pull-to-refresh gesture state machine with axis locking,
 * asymptotic resistance, single-touch tracking, and settle lifecycle.
 */
export function usePullToRefresh({
  onRefresh,
  threshold = 64,
  maxPull = 108,
  disabled = false,
  targetRef,
  minRefreshDurationMs = 300,
  settleDurationMs = 220,
}: UsePullToRefreshOptions) {
  const [pullDistance, setPullDistance] = useState(0);
  const [status, setStatus] = useState<PullToRefreshStatus>('idle');

  const phaseRef = useRef<InternalPhase>('idle');
  const statusRef = useRef<PullToRefreshStatus>('idle');
  const activeTouchIdRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const pullOriginYRef = useRef(0);
  const pullDistanceRef = useRef(0);
  const wasReadyRef = useRef(false);
  const settleTimerRef = useRef<number | null>(null);
  const minDelayTimerRef = useRef<number | null>(null);
  const minDelayResolveRef = useRef<(() => void) | null>(null);
  const runIdRef = useRef(0);
  const mountedRef = useRef(true);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const hasOnRefresh = Boolean(onRefresh);

  useEffect(() => {
    if (disabled || !hasOnRefresh || typeof window === 'undefined') {
      runIdRef.current += 1;
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      if (minDelayTimerRef.current !== null) {
        window.clearTimeout(minDelayTimerRef.current);
        minDelayTimerRef.current = null;
      }
      minDelayResolveRef.current?.();
      minDelayResolveRef.current = null;
      phaseRef.current = 'idle';
      statusRef.current = 'idle';
      activeTouchIdRef.current = null;
      pullDistanceRef.current = 0;
      wasReadyRef.current = false;
      setPullDistance(0);
      setStatus('idle');
      return;
    }

    const listenTarget: EventTarget = targetRef?.current ?? window;

    const updateStatus = (next: PullToRefreshStatus) => {
      if (statusRef.current !== next) {
        statusRef.current = next;
        setStatus(next);
      }
    };

    const clearTimers = () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      if (minDelayTimerRef.current !== null) {
        window.clearTimeout(minDelayTimerRef.current);
        minDelayTimerRef.current = null;
      }
      minDelayResolveRef.current?.();
      minDelayResolveRef.current = null;
    };

    const hardReset = () => {
      runIdRef.current += 1;
      clearTimers();
      phaseRef.current = 'idle';
      activeTouchIdRef.current = null;
      pullDistanceRef.current = 0;
      wasReadyRef.current = false;
      if (mountedRef.current) {
        setPullDistance(0);
        updateStatus('idle');
      }
    };

    const beginSettle = () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      activeTouchIdRef.current = null;
      wasReadyRef.current = false;
      pullDistanceRef.current = 0;
      setPullDistance(0);

      if (settleDurationMs <= 0) {
        phaseRef.current = 'idle';
        updateStatus('idle');
        return;
      }

      phaseRef.current = 'settling';
      updateStatus('settling');
      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        if (!mountedRef.current) return;
        phaseRef.current = 'idle';
        updateStatus('idle');
      }, settleDurationMs);
    };

    const abortGesture = () => {
      if (phaseRef.current === 'pulling') {
        beginSettle();
      } else if (phaseRef.current === 'armed') {
        phaseRef.current = 'idle';
        activeTouchIdRef.current = null;
      }
    };

    const handleTouchStart = (evt: Event) => {
      const e = evt as TouchEvent;
      if (phaseRef.current === 'refreshing') return;
      if (!e.touches || e.touches.length !== 1) {
        abortGesture();
        return;
      }
      if (getWindowScrollTop() > 1) return;
      if ((window.visualViewport?.scale ?? 1) > 1.02) return;
      if (document.body?.classList?.contains('keyboard-open')) return;
      if (hasOpenModal()) return;
      if (isExcludedTarget(e.target, targetRef?.current ?? null)) return;

      if (phaseRef.current === 'settling') {
        if (settleTimerRef.current !== null) {
          window.clearTimeout(settleTimerRef.current);
          settleTimerRef.current = null;
        }
        updateStatus('idle');
      }

      const touch = e.touches[0];
      activeTouchIdRef.current = typeof touch.identifier === 'number' ? touch.identifier : null;
      startXRef.current = touch.clientX;
      startYRef.current = touch.clientY;
      pullOriginYRef.current = touch.clientY;
      wasReadyRef.current = false;
      phaseRef.current = 'armed';
    };

    const handleTouchMove = (evt: Event) => {
      const e = evt as TouchEvent;
      if (phaseRef.current !== 'armed' && phaseRef.current !== 'pulling') return;
      if (!e.touches || e.touches.length !== 1) {
        abortGesture();
        return;
      }
      if (getWindowScrollTop() > 2) {
        abortGesture();
        return;
      }

      const touch = findTrackedTouch(e.touches, activeTouchIdRef.current);
      if (!touch) {
        abortGesture();
        return;
      }

      const dx = touch.clientX - startXRef.current;
      const dy = touch.clientY - startYRef.current;

      if (phaseRef.current === 'armed') {
        if (dy < -3) {
          phaseRef.current = 'idle';
          activeTouchIdRef.current = null;
          return;
        }
        if (Math.abs(dx) > 8 && Math.abs(dx) >= Math.max(dy, 0) * 0.67) {
          phaseRef.current = 'idle';
          activeTouchIdRef.current = null;
          return;
        }
        if (dy >= 6 && dy > Math.abs(dx) * 1.5) {
          if (e.cancelable) e.preventDefault();
        }
        if (dy >= 8 && dy > Math.abs(dx) * 1.5) {
          phaseRef.current = 'pulling';
          pullOriginYRef.current = startYRef.current + 8;
        } else {
          return;
        }
      }

      const effectiveDy = touch.clientY - pullOriginYRef.current;
      if (effectiveDy <= 0) {
        if (pullDistanceRef.current !== 0) {
          pullDistanceRef.current = 0;
          wasReadyRef.current = false;
          setPullDistance(0);
          updateStatus('pulling');
        }
        if (e.cancelable) e.preventDefault();
        return;
      }

      if (e.cancelable) e.preventDefault();

      const distance = applyResistance(effectiveDy, maxPull);
      const isReady = distance >= threshold;

      if (isReady && !wasReadyRef.current) {
        wasReadyRef.current = true;
        try {
          navigator.vibrate?.(10);
        } catch {
          // Ignore vibrate errors on unsupported environments
        }
      } else if (!isReady && wasReadyRef.current) {
        wasReadyRef.current = false;
      }

      if (distance !== pullDistanceRef.current) {
        pullDistanceRef.current = distance;
        setPullDistance(distance);
      }
      updateStatus(isReady ? 'ready' : 'pulling');
    };

    const handleTouchEnd = async (evt: Event) => {
      const e = evt as TouchEvent;
      if (phaseRef.current !== 'armed' && phaseRef.current !== 'pulling') return;

      if (
        activeTouchIdRef.current !== null &&
        e.changedTouches &&
        e.changedTouches.length > 0 &&
        e.touches &&
        e.touches.length > 0
      ) {
        let trackedEnded = false;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === activeTouchIdRef.current) {
            trackedEnded = true;
            break;
          }
        }
        if (!trackedEnded) return;
      }

      if (phaseRef.current === 'armed') {
        phaseRef.current = 'idle';
        activeTouchIdRef.current = null;
        return;
      }

      activeTouchIdRef.current = null;
      const finalDistance = pullDistanceRef.current;

      if (finalDistance >= threshold && onRefreshRef.current) {
        const currentRunId = ++runIdRef.current;
        phaseRef.current = 'refreshing';
        pullDistanceRef.current = threshold;
        wasReadyRef.current = false;
        setPullDistance(threshold);
        updateStatus('refreshing');

        const startedAt = Date.now();
        try {
          await onRefreshRef.current();
        } catch (err) {
          console.error(err);
        } finally {
          if (runIdRef.current !== currentRunId || !mountedRef.current) return;
          const remaining = minRefreshDurationMs - (Date.now() - startedAt);
          if (remaining > 0) {
            await new Promise<void>((resolve) => {
              minDelayResolveRef.current = resolve;
              minDelayTimerRef.current = window.setTimeout(() => {
                minDelayTimerRef.current = null;
                minDelayResolveRef.current = null;
                resolve();
              }, remaining);
            });
          }
          if (runIdRef.current !== currentRunId || !mountedRef.current) return;
          beginSettle();
        }
      } else {
        beginSettle();
      }
    };

    const handleTouchCancel = () => {
      abortGesture();
    };

    const handleWindowBlur = () => {
      abortGesture();
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        abortGesture();
      }
    };

    listenTarget.addEventListener('touchstart', handleTouchStart, { passive: true });
    listenTarget.addEventListener('touchmove', handleTouchMove, { passive: false });
    listenTarget.addEventListener('touchend', handleTouchEnd, { passive: true });
    listenTarget.addEventListener('touchcancel', handleTouchCancel, { passive: true });
    window.addEventListener('blur', handleWindowBlur);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      listenTarget.removeEventListener('touchstart', handleTouchStart);
      listenTarget.removeEventListener('touchmove', handleTouchMove);
      listenTarget.removeEventListener('touchend', handleTouchEnd);
      listenTarget.removeEventListener('touchcancel', handleTouchCancel);
      window.removeEventListener('blur', handleWindowBlur);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      hardReset();
    };
  }, [disabled, hasOnRefresh, threshold, maxPull, minRefreshDurationMs, settleDurationMs, targetRef]);

  const progress = Math.min(1, pullDistance / Math.max(threshold, 1));
  const isPulling = status === 'pulling' || status === 'ready';
  const isRefreshing = status === 'refreshing';
  const isReadyToRefresh = status === 'ready';

  return {
    pullDistance,
    progress,
    status,
    isPulling,
    isRefreshing,
    isReadyToRefresh,
  };
}
