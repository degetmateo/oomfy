import React, { useCallback, useRef, useState } from 'react';

interface Options {
  onDismiss: () => void;
  onDragChange?: (dragging: boolean) => void;
}

const SWIPE_UP_THRESHOLD = -24;
const SWIPE_X_THRESHOLD = 56;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function useToastSwipeDismiss({ onDismiss, onDragChange }: Options) {
  const [drag, setDrag] = useState({ x: 0, y: 0, isDragging: false });
  const originRef = useRef<{ x: number; y: number; source: 'pointer' | 'touch' } | null>(null);
  const swipedRef = useRef(false);

  const isInteractiveTarget = (target: EventTarget | null) =>
    Boolean(target instanceof Element && target.closest('a, button'));

  const reset = useCallback(() => {
    originRef.current = null;
    setDrag({ x: 0, y: 0, isDragging: false });
    onDragChange?.(false);
  }, [onDragChange]);

  const start = useCallback(
    (x: number, y: number, source: 'pointer' | 'touch', target: EventTarget | null) => {
      if (originRef.current || isInteractiveTarget(target)) return;
      originRef.current = { x, y, source };
      swipedRef.current = false;
      setDrag({ x: 0, y: 0, isDragging: true });
      onDragChange?.(true);
    },
    [onDragChange]
  );

  const move = useCallback(
    (x: number, y: number, source: 'pointer' | 'touch') => {
      const origin = originRef.current;
      if (!origin || origin.source !== source) return;
      const dx = x - origin.x;
      const dy = y - origin.y;
      setDrag({ x: clamp(dx, -96, 96), y: clamp(dy, -84, 14), isDragging: true });
      if (dy <= SWIPE_UP_THRESHOLD || Math.abs(dx) >= SWIPE_X_THRESHOLD) {
        swipedRef.current = true;
        originRef.current = null;
        onDragChange?.(false);
        onDismiss();
      }
    },
    [onDismiss, onDragChange]
  );

  const end = useCallback(
    (source: 'pointer' | 'touch') => {
      if (originRef.current?.source !== source) return;
      reset();
    },
    [reset]
  );

  const consumeSwiped = useCallback(() => {
    if (!swipedRef.current) return false;
    swipedRef.current = false;
    return true;
  }, []);

  const swipeHandlers = {
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      if (t) start(t.clientX, t.clientY, 'touch', e.target);
    },
    onTouchMove: (e: React.TouchEvent) => {
      const t = e.touches[0];
      if (t) move(t.clientX, t.clientY, 'touch');
    },
    onTouchEnd: () => end('touch'),
    onTouchCancel: () => end('touch'),
    onPointerDown: (e: React.PointerEvent) => start(e.clientX, e.clientY, 'pointer', e.target),
    onPointerMove: (e: React.PointerEvent) => move(e.clientX, e.clientY, 'pointer'),
    onPointerUp: () => end('pointer'),
    onPointerCancel: () => end('pointer'),
  };

  return { dragX: drag.x, dragY: drag.y, isDragging: drag.isDragging, swipeHandlers, consumeSwiped, reset };
}
