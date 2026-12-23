import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Point2D } from '../../../utils/touchPinchMath.js';
import { clampViewerIndex } from '../../shared/mediaViewerTypes.js';
import { useNativeModalDialog } from '../../shared/useNativeModalDialog.js';
import { DismissFeedback } from './mobileViewerGestureMath.js';
import {
  GestureMode, MobileGestureContext, PinchState, processTouchEnd,
  processTouchMove, processTouchStart, resetTransientGestureState,
  TapState, TouchStartState,
} from './mobileViewerTouchHandlers.js';

const NEUTRAL_DISMISS: DismissFeedback = { translateY: 0, backdropOpacity: 1, scale: 1 };

export function useMobileMediaViewer(
  itemsLength: number,
  initialIndex: number,
  onClose: () => void
) {
  const [activeIndex, setActiveIndex] = useState(() => clampViewerIndex(initialIndex, itemsLength));
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState<Point2D>({ x: 0, y: 0 });
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const [dismissFeedback, setDismissFeedback] = useState<DismissFeedback>(NEUTRAL_DISMISS);
  const [isInteracting, setIsInteracting] = useState(false);
  const [showChrome, setShowChrome] = useState(true);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useNativeModalDialog(itemsLength > 0, onClose);
  const gestureModeRef = useRef<GestureMode>('idle');
  const scaleRef = useRef(1);
  const posRef = useRef<Point2D>({ x: 0, y: 0 });
  const pinchRef = useRef<PinchState | null>(null);
  const touchStartRef = useRef<TouchStartState | null>(null);
  const panStartRef = useRef<Point2D>({ x: 0, y: 0 });
  const lastTapRef = useRef<TapState | null>(null);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const resetZoom = useCallback(() => {
    scaleRef.current = 1;
    posRef.current = { x: 0, y: 0 };
    setScale(1);
    setPosition({ x: 0, y: 0 });
  }, []);

  const toggleChrome = useCallback(() => setShowChrome((prev) => !prev), []);

  const buildCtx = (): MobileGestureContext => ({
    itemsLength,
    activeIndex,
    stageEl: stageRef.current,
    gestureModeRef,
    scaleRef,
    posRef,
    pinchRef,
    touchStartRef,
    panStartRef,
    lastTapRef,
    tapTimerRef,
    setScale,
    setPosition,
    setSwipeOffsetX,
    setDismissFeedback,
    setIsInteracting,
    setActiveIndex: (idx) => setActiveIndex(clampViewerIndex(idx, itemsLength)),
    toggleChrome,
    onClose: () => onCloseRef.current(),
  });

  useEffect(() => { setActiveIndex(clampViewerIndex(initialIndex, itemsLength)); }, [initialIndex, itemsLength]);
  useEffect(() => {
    resetZoom();
    setSwipeOffsetX(0);
    setDismissFeedback(NEUTRAL_DISMISS);
  }, [activeIndex, resetZoom]);

  useEffect(() => {
    const stageEl = stageRef.current;
    const preventNativeTouch = (e: Event) => {
      if (e.cancelable) e.preventDefault();
    };
    const abortGesture = () => resetTransientGestureState(buildCtx());
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') abortGesture();
    };

    stageEl?.addEventListener('touchmove', preventNativeTouch, { passive: false });
    stageEl?.addEventListener('gesturestart', preventNativeTouch, { passive: false });
    window.addEventListener('blur', abortGesture);
    window.addEventListener('popstate', abortGesture);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stageEl?.removeEventListener('touchmove', preventNativeTouch);
      stageEl?.removeEventListener('gesturestart', preventNativeTouch);
      window.removeEventListener('blur', abortGesture);
      window.removeEventListener('popstate', abortGesture);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (tapTimerRef.current !== null) clearTimeout(tapTimerRef.current);
    };
  });

  const handleTouchStart = (e: React.TouchEvent) => processTouchStart(e, buildCtx());
  const handleTouchMove = (e: React.TouchEvent) => processTouchMove(e, buildCtx());
  const handleTouchEnd = (e: React.TouchEvent) => processTouchEnd(e, buildCtx());
  const handleTouchCancel = () => resetTransientGestureState(buildCtx());

  return {
    activeIndex, scale, position, swipeOffsetX, dismissFeedback,
    isInteracting, showChrome, stageRef, dialogRef, resetZoom,
    handleTouchStart, handleTouchMove, handleTouchEnd, handleTouchCancel,
  };
}
