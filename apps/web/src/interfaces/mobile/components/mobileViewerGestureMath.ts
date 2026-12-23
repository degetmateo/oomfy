import { Point2D } from '../../../utils/touchPinchMath.js';

export const MOBILE_MIN_PINCH_SCALE = 0.5;
export const MOBILE_SETTLED_MIN_SCALE = 1;
export const MOBILE_MAX_SCALE = 5;
export const MOBILE_DOUBLE_TAP_SCALE = 2.5;
export const MOBILE_ZOOMED_THRESHOLD = 1.02;

export const GESTURE_LOCK_SLOP_PX = 8;
export const AXIS_LOCK_RATIO = 1.1;

export const SWIPE_COMMIT_MAX_PX = 80;
export const SWIPE_COMMIT_RATIO = 0.22;
export const SWIPE_VELOCITY_PX_MS = 0.45;
export const SWIPE_FLICK_MIN_PX = 24;

export const DISMISS_COMMIT_PX = 80;
export const DISMISS_VELOCITY_PX_MS = 0.5;
export const DISMISS_FLICK_MIN_PX = 32;

export const DOUBLE_TAP_WINDOW_MS = 280;
export const DOUBLE_TAP_MAX_DIST_PX = 28;

export function clampMobilePinchScale(value: number): number {
  return Math.min(MOBILE_MAX_SCALE, Math.max(MOBILE_MIN_PINCH_SCALE, Number(value.toFixed(2))));
}

export function computeDampedSwipeX(dx: number, activeIndex: number, count: number): number {
  const pullingPastStart = activeIndex <= 0 && dx > 0;
  const pullingPastEnd = activeIndex >= count - 1 && dx < 0;
  return pullingPastStart || pullingPastEnd ? Number((dx * 0.28).toFixed(1)) : dx;
}

export function shouldCommitHorizontalSwipe(
  dx: number,
  velocityX: number,
  viewportWidth: number
): -1 | 0 | 1 {
  const width = viewportWidth > 0 ? viewportWidth : 390;
  const distThreshold = Math.min(SWIPE_COMMIT_MAX_PX, width * SWIPE_COMMIT_RATIO);
  const absDx = Math.abs(dx);
  const committed =
    absDx >= distThreshold || (Math.abs(velocityX) >= SWIPE_VELOCITY_PX_MS && absDx >= SWIPE_FLICK_MIN_PX);

  if (!committed) return 0;
  return dx < 0 ? 1 : -1;
}

export interface DismissFeedback {
  translateY: number;
  backdropOpacity: number;
  scale: number;
}

export function computeDismissFeedback(dragY: number): DismissFeedback {
  if (dragY >= 0) {
    return { translateY: Number((dragY * 0.2).toFixed(1)), backdropOpacity: 1, scale: 1 };
  }
  const progress = Math.min(1, -dragY / 260);
  return {
    translateY: dragY,
    backdropOpacity: Math.max(0.15, Number((1 - progress * 0.85).toFixed(3))),
    scale: Math.max(0.85, Number((1 - progress * 0.12).toFixed(3))),
  };
}

export function shouldCommitVerticalDismiss(dy: number, velocityY: number): boolean {
  return dy <= -DISMISS_COMMIT_PX || (velocityY <= -DISMISS_VELOCITY_PX_MS && dy <= -DISMISS_FLICK_MIN_PX);
}

export function clampMobilePan(pos: Point2D, scale: number, rect?: DOMRect): Point2D {
  if (scale <= MOBILE_SETTLED_MIN_SCALE) return { x: 0, y: 0 };
  if (!rect || rect.width === 0 || rect.height === 0) return pos;
  const maxX = ((scale - 1) * rect.width) / 2;
  const maxY = ((scale - 1) * rect.height) / 2;
  return {
    x: Math.min(maxX, Math.max(-maxX, pos.x)),
    y: Math.min(maxY, Math.max(-maxY, pos.y)),
  };
}
