import type React from 'react';

export const SWIPE_EDGE_EXCLUSION_PX = 44;
export const SWIPE_DIRECTION_SLOP_PX = 10;
export const SWIPE_HORIZONTAL_RATIO = 1.25;
export const SWIPE_TRIGGER_THRESHOLD_PX = 56;
export const SWIPE_MAX_OFFSET_PX = 72;
export const SWIPE_VIEWPORT_ABORT_DELTA_PX = 40;

export function isBlockedSwipeTarget(target: EventTarget | null): boolean {
  return Boolean(
    (target as HTMLElement | null)?.closest(
      '[data-no-swipe="true"], input, textarea, select, [role="dialog"]',
    ),
  );
}

export function getViewportWidth(): number {
  if (typeof window === 'undefined') return 0;
  return window.innerWidth || document.documentElement?.clientWidth || 0;
}

export function getViewportHeight(): number {
  if (typeof window === 'undefined') return 0;
  return Math.round(window.visualViewport?.height ?? window.innerHeight ?? 0);
}

export function isInSystemEdgeZone(clientX: number, viewportWidth: number): boolean {
  if (viewportWidth <= SWIPE_EDGE_EXCLUSION_PX * 2) return false;
  return clientX <= SWIPE_EDGE_EXCLUSION_PX || clientX >= viewportWidth - SWIPE_EDGE_EXCLUSION_PX;
}

export function computeDampedSwipeOffset(dx: number): number {
  if (dx <= 0) return 0;
  const dampened =
    dx <= SWIPE_TRIGGER_THRESHOLD_PX
      ? dx
      : SWIPE_TRIGGER_THRESHOLD_PX + (dx - SWIPE_TRIGGER_THRESHOLD_PX) * 0.25;
  return Math.min(SWIPE_MAX_OFFSET_PX, Math.round(dampened));
}

export function findTrackedTouch(
  touches: ArrayLike<React.Touch> | undefined,
  id: number | null,
): React.Touch | null {
  if (!touches || touches.length === 0) return null;
  if (id === null) return touches[0] ?? null;
  for (let i = 0; i < touches.length; i += 1) {
    if (touches[i].identifier === id) return touches[i];
  }
  return touches[0]?.identifier === undefined ? touches[0] : null;
}

export function attachSwipeInterruptListeners(
  initialHeight: number,
  onAbort: () => void,
): (() => void) | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const onVisibility = () => {
    if (document.hidden) onAbort();
  };
  const onViewportResize = () => {
    if (Math.abs(getViewportHeight() - initialHeight) > SWIPE_VIEWPORT_ABORT_DELTA_PX) {
      onAbort();
    }
  };
  window.addEventListener('blur', onAbort);
  window.addEventListener('popstate', onAbort);
  document.addEventListener('visibilitychange', onVisibility);
  window.visualViewport?.addEventListener('resize', onViewportResize);
  return () => {
    window.removeEventListener('blur', onAbort);
    window.removeEventListener('popstate', onAbort);
    document.removeEventListener('visibilitychange', onVisibility);
    window.visualViewport?.removeEventListener('resize', onViewportResize);
  };
}
