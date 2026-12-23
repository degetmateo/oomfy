import type React from 'react';
import { computePinchPosition, getTouchDistance, getTouchMidpoint, Point2D } from '../../../utils/touchPinchMath.js';
import {
  AXIS_LOCK_RATIO, clampMobilePan, clampMobilePinchScale, computeDampedSwipeX,
  computeDismissFeedback, DismissFeedback, DOUBLE_TAP_MAX_DIST_PX, DOUBLE_TAP_WINDOW_MS,
  GESTURE_LOCK_SLOP_PX, MOBILE_DOUBLE_TAP_SCALE, MOBILE_SETTLED_MIN_SCALE,
  MOBILE_ZOOMED_THRESHOLD, shouldCommitHorizontalSwipe, shouldCommitVerticalDismiss,
} from './mobileViewerGestureMath.js';

export type GestureMode = 'idle' | 'pending' | 'swipe-x' | 'dismiss-y' | 'pan' | 'pinch';
export interface PinchState { startDist: number; startScale: number; lastMid: Point2D; }
export interface TouchStartState { x: number; y: number; time: number; id: number | null; }
export interface TapState { x: number; y: number; time: number; }

export interface MobileGestureContext {
  itemsLength: number;
  activeIndex: number;
  stageEl: HTMLDivElement | null;
  gestureModeRef: React.MutableRefObject<GestureMode>;
  scaleRef: React.MutableRefObject<number>;
  posRef: React.MutableRefObject<Point2D>;
  pinchRef: React.MutableRefObject<PinchState | null>;
  touchStartRef: React.MutableRefObject<TouchStartState | null>;
  panStartRef: React.MutableRefObject<Point2D>;
  lastTapRef: React.MutableRefObject<TapState | null>;
  tapTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  setScale: (v: number) => void;
  setPosition: (p: Point2D) => void;
  setSwipeOffsetX: (x: number) => void;
  setDismissFeedback: (fb: DismissFeedback) => void;
  setIsInteracting: (v: boolean) => void;
  setActiveIndex: (idx: number) => void;
  toggleChrome: () => void;
  onClose: () => void;
}

const NEUTRAL_DISMISS: DismissFeedback = { translateY: 0, backdropOpacity: 1, scale: 1 };

function findTouch(touches: React.TouchList, id: number | null): React.Touch | null {
  if (id === null) return touches[0] ?? null;
  for (let i = 0; i < touches.length; i += 1) {
    if (touches[i].identifier === id) return touches[i];
  }
  return touches[0] ?? null;
}

function clearTapTimer(ctx: MobileGestureContext) {
  if (ctx.tapTimerRef.current !== null) {
    clearTimeout(ctx.tapTimerRef.current);
    ctx.tapTimerRef.current = null;
  }
}

export function resetTransientGestureState(ctx: MobileGestureContext) {
  ctx.gestureModeRef.current = 'idle';
  ctx.pinchRef.current = null;
  ctx.touchStartRef.current = null;
  ctx.setIsInteracting(false);
  ctx.setSwipeOffsetX(0);
  ctx.setDismissFeedback(NEUTRAL_DISMISS);
}

export function processTouchStart(e: React.TouchEvent, ctx: MobileGestureContext) {
  e.stopPropagation();
  clearTapTimer(ctx);
  if (e.touches.length === 2) {
    ctx.gestureModeRef.current = 'pinch';
    ctx.setSwipeOffsetX(0);
    ctx.setDismissFeedback(NEUTRAL_DISMISS);
    ctx.pinchRef.current = {
      startDist: getTouchDistance(e.touches[0], e.touches[1]),
      startScale: ctx.scaleRef.current,
      lastMid: getTouchMidpoint(e.touches[0], e.touches[1]),
    };
    ctx.setIsInteracting(true);
    return;
  }
  if (e.touches.length === 1) {
    const t = e.touches[0];
    ctx.pinchRef.current = null;
    ctx.touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), id: t.identifier ?? null };
    if (ctx.scaleRef.current > MOBILE_ZOOMED_THRESHOLD) {
      ctx.gestureModeRef.current = 'pan';
      ctx.panStartRef.current = { x: t.clientX - ctx.posRef.current.x, y: t.clientY - ctx.posRef.current.y };
    } else {
      ctx.gestureModeRef.current = 'pending';
    }
    ctx.setIsInteracting(true);
  }
}

export function processTouchMove(e: React.TouchEvent, ctx: MobileGestureContext) {
  e.stopPropagation();
  if (e.touches.length === 2) {
    const dist = getTouchDistance(e.touches[0], e.touches[1]);
    const mid = getTouchMidpoint(e.touches[0], e.touches[1]);
    if (ctx.gestureModeRef.current !== 'pinch' || !ctx.pinchRef.current || ctx.pinchRef.current.startDist <= 0) {
      ctx.gestureModeRef.current = 'pinch';
      ctx.setSwipeOffsetX(0);
      ctx.setDismissFeedback(NEUTRAL_DISMISS);
      ctx.pinchRef.current = { startDist: dist, startScale: ctx.scaleRef.current, lastMid: mid };
      ctx.setIsInteracting(true);
      return;
    }
    const nextScale = clampMobilePinchScale(ctx.pinchRef.current.startScale * (dist / ctx.pinchRef.current.startDist));
    const nextPos = computePinchPosition(ctx.stageEl?.getBoundingClientRect(), ctx.scaleRef.current, nextScale, ctx.posRef.current, ctx.pinchRef.current.lastMid, mid);
    ctx.pinchRef.current.lastMid = mid;
    ctx.scaleRef.current = nextScale;
    ctx.posRef.current = nextPos;
    ctx.setScale(nextScale);
    ctx.setPosition(nextPos);
    return;
  }
  if (e.touches.length !== 1) return;
  const start = ctx.touchStartRef.current;
  const t = findTouch(e.touches, start?.id ?? null);
  if (!t) return;

  if (ctx.gestureModeRef.current === 'pan') {
    const raw = { x: t.clientX - ctx.panStartRef.current.x, y: t.clientY - ctx.panStartRef.current.y };
    const next = clampMobilePan(raw, ctx.scaleRef.current, ctx.stageEl?.getBoundingClientRect());
    ctx.posRef.current = next;
    ctx.setPosition(next);
    return;
  }
  if (!start) return;
  const dx = t.clientX - start.x;
  const dy = t.clientY - start.y;

  if (ctx.gestureModeRef.current === 'pending') {
    if (Math.hypot(dx, dy) <= GESTURE_LOCK_SLOP_PX) return;
    if (Math.abs(dx) >= Math.abs(dy) * AXIS_LOCK_RATIO && ctx.itemsLength > 1) ctx.gestureModeRef.current = 'swipe-x';
    else if (dy < 0 && Math.abs(dy) > Math.abs(dx) * AXIS_LOCK_RATIO) ctx.gestureModeRef.current = 'dismiss-y';
  }
  if (ctx.gestureModeRef.current === 'swipe-x') ctx.setSwipeOffsetX(computeDampedSwipeX(dx, ctx.activeIndex, ctx.itemsLength));
  else if (ctx.gestureModeRef.current === 'dismiss-y') ctx.setDismissFeedback(computeDismissFeedback(dy));
}

export function processTouchEnd(e: React.TouchEvent, ctx: MobileGestureContext) {
  e.stopPropagation();
  if (e.touches.length === 1 && ctx.gestureModeRef.current === 'pinch') {
    ctx.pinchRef.current = null;
    const rem = e.touches[0];
    ctx.touchStartRef.current = { x: rem.clientX, y: rem.clientY, time: Date.now(), id: rem.identifier ?? null };
    if (ctx.scaleRef.current > MOBILE_ZOOMED_THRESHOLD) {
      ctx.gestureModeRef.current = 'pan';
      ctx.panStartRef.current = { x: rem.clientX - ctx.posRef.current.x, y: rem.clientY - ctx.posRef.current.y };
    } else {
      ctx.gestureModeRef.current = 'idle';
    }
    return;
  }
  if (e.touches.length > 0) return;

  const mode = ctx.gestureModeRef.current;
  const start = ctx.touchStartRef.current;
  const endTouch = findTouch(e.changedTouches, start?.id ?? null);
  const dt = start ? Math.max(1, Date.now() - start.time) : 1;
  const dx = start && endTouch ? endTouch.clientX - start.x : 0;
  const dy = start && endTouch ? endTouch.clientY - start.y : 0;
  resetTransientGestureState(ctx);

  if (mode === 'pinch') {
    if (ctx.scaleRef.current < MOBILE_SETTLED_MIN_SCALE) {
      ctx.scaleRef.current = MOBILE_SETTLED_MIN_SCALE;
      ctx.posRef.current = { x: 0, y: 0 };
      ctx.setScale(MOBILE_SETTLED_MIN_SCALE);
      ctx.setPosition({ x: 0, y: 0 });
    } else {
      const clamped = clampMobilePan(ctx.posRef.current, ctx.scaleRef.current, ctx.stageEl?.getBoundingClientRect());
      ctx.posRef.current = clamped;
      ctx.setPosition(clamped);
    }
    return;
  }
  if (mode === 'swipe-x') {
    const dir = shouldCommitHorizontalSwipe(dx, dx / dt, typeof window !== 'undefined' ? window.innerWidth : 390);
    const nextIdx = ctx.activeIndex + dir;
    if (dir !== 0 && nextIdx >= 0 && nextIdx < ctx.itemsLength) ctx.setActiveIndex(nextIdx);
    return;
  }
  if (mode === 'dismiss-y') {
    if (shouldCommitVerticalDismiss(dy, dy / dt)) ctx.onClose();
    return;
  }
  if (mode === 'pending' && endTouch && Math.hypot(dx, dy) <= GESTURE_LOCK_SLOP_PX) {
    const now = Date.now();
    const prevTap = ctx.lastTapRef.current;
    if (prevTap && now - prevTap.time <= DOUBLE_TAP_WINDOW_MS && Math.hypot(endTouch.clientX - prevTap.x, endTouch.clientY - prevTap.y) <= DOUBLE_TAP_MAX_DIST_PX) {
      ctx.lastTapRef.current = null;
      if (ctx.scaleRef.current > MOBILE_ZOOMED_THRESHOLD) {
        ctx.scaleRef.current = 1; ctx.posRef.current = { x: 0, y: 0 };
        ctx.setScale(1); ctx.setPosition({ x: 0, y: 0 });
      } else {
        const tapPt = { x: endTouch.clientX, y: endTouch.clientY };
        const nextPos = clampMobilePan(computePinchPosition(ctx.stageEl?.getBoundingClientRect(), 1, MOBILE_DOUBLE_TAP_SCALE, { x: 0, y: 0 }, tapPt, tapPt), MOBILE_DOUBLE_TAP_SCALE, ctx.stageEl?.getBoundingClientRect());
        ctx.scaleRef.current = MOBILE_DOUBLE_TAP_SCALE; ctx.posRef.current = nextPos;
        ctx.setScale(MOBILE_DOUBLE_TAP_SCALE); ctx.setPosition(nextPos);
      }
    } else {
      ctx.lastTapRef.current = { x: endTouch.clientX, y: endTouch.clientY, time: now };
      ctx.tapTimerRef.current = setTimeout(() => { ctx.tapTimerRef.current = null; ctx.toggleChrome(); }, DOUBLE_TAP_WINDOW_MS);
    }
  }
}
