import { useState, useRef, useCallback, useEffect } from 'react';
import type React from 'react';
import {
  SWIPE_DIRECTION_SLOP_PX,
  SWIPE_HORIZONTAL_RATIO,
  SWIPE_TRIGGER_THRESHOLD_PX,
  isBlockedSwipeTarget,
  getViewportWidth,
  getViewportHeight,
  isInSystemEdgeZone,
  computeDampedSwipeOffset,
  findTrackedTouch,
  attachSwipeInterruptListeners,
} from './swipeReplyHelpers.js';

interface SwipeStart {
  x: number;
  y: number;
  id: number | null;
}

export function useSwipeReply(onReply?: () => void, options: { enabled?: boolean } = {}) {
  const { enabled = true } = options;
  const [offset, setOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isTriggered, setIsTriggered] = useState(false);

  const startRef = useRef<SwipeStart | null>(null);
  const isHorizontalRef = useRef<boolean | null>(null);
  const isTriggeredRef = useRef(false);
  const offsetRef = useRef(0);
  const isDraggingRef = useRef(false);
  const onReplyRef = useRef(onReply);
  onReplyRef.current = onReply;
  const detachInterruptsRef = useRef<(() => void) | null>(null);

  const reset = useCallback(() => {
    detachInterruptsRef.current?.();
    detachInterruptsRef.current = null;
    startRef.current = null;
    isHorizontalRef.current = null;
    isTriggeredRef.current = false;
    if (offsetRef.current !== 0) { offsetRef.current = 0; setOffset(0); }
    if (isDraggingRef.current) { isDraggingRef.current = false; setIsDragging(false); }
    setIsTriggered((prev) => (prev ? false : prev));
  }, []);

  useEffect(() => () => reset(), [reset]);
  useEffect(() => { if (!enabled) reset(); }, [enabled, reset]);

  const onTouchStart = (e: React.TouchEvent) => {
    if (!enabled || e.touches.length !== 1 || isBlockedSwipeTarget(e.target)) {
      if (startRef.current) reset();
      return;
    }
    const touch = e.touches[0];
    if (!touch || isInSystemEdgeZone(touch.clientX, getViewportWidth())) {
      if (startRef.current) reset();
      return;
    }
    startRef.current = { x: touch.clientX, y: touch.clientY, id: touch.identifier ?? null };
    isHorizontalRef.current = null;
    isTriggeredRef.current = false;
    detachInterruptsRef.current?.();
    detachInterruptsRef.current = attachSwipeInterruptListeners(getViewportHeight(), reset);
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const start = startRef.current;
    if (!enabled || !start) return;
    if (e.touches.length !== 1) { reset(); return; }
    const touch = findTrackedTouch(e.touches, start.id);
    if (!touch) return;

    const dx = start.x - touch.clientX;
    const dy = touch.clientY - start.y;
    if (isHorizontalRef.current === null) {
      if (Math.abs(dx) <= SWIPE_DIRECTION_SLOP_PX && Math.abs(dy) <= SWIPE_DIRECTION_SLOP_PX) return;
      isHorizontalRef.current = dx > 0 && dx > Math.abs(dy) * SWIPE_HORIZONTAL_RATIO;
      if (!isHorizontalRef.current) { reset(); return; }
    }
    if (!isDraggingRef.current) { isDraggingRef.current = true; setIsDragging(true); }

    const nextOffset = computeDampedSwipeOffset(dx);
    const nextTriggered = dx >= SWIPE_TRIGGER_THRESHOLD_PX;
    if (offsetRef.current !== nextOffset) { offsetRef.current = nextOffset; setOffset(nextOffset); }
    if (isTriggeredRef.current !== nextTriggered) { isTriggeredRef.current = nextTriggered; setIsTriggered(nextTriggered); }
  };

  const onTouchEnd = (e?: React.TouchEvent) => {
    const start = startRef.current;
    if (!start) return;
    const hasChanged = Boolean(e?.changedTouches && e.changedTouches.length > 0);
    const endTouch = hasChanged ? findTrackedTouch(e?.changedTouches, start.id) : null;
    if (hasChanged && !endTouch) return;
    const finalDx = endTouch ? start.x - endTouch.clientX : null;
    const shouldReply =
      enabled && isHorizontalRef.current === true && isTriggeredRef.current &&
      (finalDx === null || finalDx >= SWIPE_TRIGGER_THRESHOLD_PX);
    reset();
    if (shouldReply) onReplyRef.current?.();
  };

  return { offset, isDragging, isTriggered, onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: reset };
}
