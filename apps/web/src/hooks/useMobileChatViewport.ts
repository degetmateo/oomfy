import React, { useEffect, useRef, useState } from 'react';
import { clearTimerList, isEditableElement, resetWindowScrollTop } from './virtualKeyboardHelpers.js';
import { blurActiveEditable } from '../utils/mobileViewportReset.js';

interface Options {
  enabled: boolean;
  onViewportChange?: (state: { keyboardOpen: boolean; height: number }) => void;
}

const DEFAULT_STYLE: React.CSSProperties = { top: '0px', bottom: '0px', height: 'auto' };

export function useMobileChatViewport({ enabled, onViewportChange }: Options): {
  isKeyboardOpen: boolean;
  viewportStyle: React.CSSProperties;
} {
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [viewportStyle, setViewportStyle] = useState<React.CSSProperties>(DEFAULT_STYLE);
  const baselineHeightRef = useRef(typeof window !== 'undefined' ? window.innerHeight || 0 : 0);
  const prevStateRef = useRef<{ keyboardOpen: boolean; height: number }>({ keyboardOpen: false, height: 0 });
  const onChangeRef = useRef(onViewportChange);
  onChangeRef.current = onViewportChange;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof document === 'undefined') {
      setIsKeyboardOpen(false);
      setViewportStyle(DEFAULT_STYLE);
      return;
    }

    document.documentElement.classList.add('mobile-chat-room-open');
    document.body.classList.add('mobile-chat-room-open');
    resetWindowScrollTop();

    let rafId = 0;
    const focusTimers: Array<ReturnType<typeof setTimeout>> = [];
    const blurTimers: Array<ReturnType<typeof setTimeout>> = [];

    const sync = (forceNotify = false) => {
      const vv = window.visualViewport;
      const layoutHeight = window.innerHeight || 0;
      const vvHeight = vv ? Math.round(vv.height) : layoutHeight;
      const vvOffsetTop = vv ? Math.max(0, Math.round(vv.offsetTop || 0)) : 0;
      const editableActive = isEditableElement(document.activeElement);

      if (!editableActive && vvHeight > baselineHeightRef.current) {
        baselineHeightRef.current = vvHeight;
      }

      const visualDelta = Math.max(0, layoutHeight - vvHeight);
      const contentDelta = Math.max(0, baselineHeightRef.current - vvHeight);
      const nextKeyboardOpen =
        visualDelta > 60 || (contentDelta > 100 && (editableActive || contentDelta > 120));
      const useInlineBox = Boolean(vv) && (nextKeyboardOpen || visualDelta > 2 || vvOffsetTop > 1);
      const nextStyle: React.CSSProperties = useInlineBox
        ? { top: `${vvOffsetTop}px`, height: `${vvHeight}px`, bottom: 'auto' }
        : DEFAULT_STYLE;

      const wasKeyboardOpen = prevStateRef.current.keyboardOpen;
      const prevHeight = prevStateRef.current.height;
      prevStateRef.current = { keyboardOpen: nextKeyboardOpen, height: vvHeight };

      if (wasKeyboardOpen && !nextKeyboardOpen) resetWindowScrollTop();
      setIsKeyboardOpen(nextKeyboardOpen);
      setViewportStyle((prev) =>
        prev.top === nextStyle.top && prev.height === nextStyle.height && prev.bottom === nextStyle.bottom
          ? prev
          : nextStyle
      );

      if (forceNotify || wasKeyboardOpen !== nextKeyboardOpen || prevHeight !== vvHeight) {
        onChangeRef.current?.({ keyboardOpen: nextKeyboardOpen, height: vvHeight });
      }
    };

    const scheduleRafSync = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(() => sync());
    };

    const onFocusIn = (e: FocusEvent) => {
      if (!isEditableElement(e.target as Element | null)) return;
      clearTimerList(blurTimers);
      clearTimerList(focusTimers);
      sync(true);
      scheduleRafSync();
      focusTimers.push(setTimeout(() => sync(true), 60), setTimeout(() => sync(true), 180), setTimeout(() => sync(true), 350));
    };

    const onFocusOut = () => {
      clearTimerList(focusTimers);
      clearTimerList(blurTimers);
      const settle = () => {
        if (!isEditableElement(document.activeElement)) resetWindowScrollTop();
        sync();
      };
      blurTimers.push(setTimeout(settle, 80), setTimeout(settle, 220), setTimeout(settle, 420));
    };

    const onOrientationChange = () => {
      baselineHeightRef.current = window.innerHeight || 0;
      sync();
      scheduleRafSync();
    };

    baselineHeightRef.current = Math.max(baselineHeightRef.current, window.innerHeight || 0);
    sync();

    const vv = window.visualViewport;
    const onVvEvent = () => sync();
    vv?.addEventListener('resize', onVvEvent);
    vv?.addEventListener('scroll', onVvEvent);
    window.addEventListener('resize', onVvEvent);
    window.addEventListener('orientationchange', onOrientationChange);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      clearTimerList(focusTimers);
      clearTimerList(blurTimers);
      vv?.removeEventListener('resize', onVvEvent);
      vv?.removeEventListener('scroll', onVvEvent);
      window.removeEventListener('resize', onVvEvent);
      window.removeEventListener('orientationchange', onOrientationChange);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      blurActiveEditable();
      document.documentElement.classList.remove('mobile-chat-room-open');
      document.body.classList.remove('mobile-chat-room-open');
      resetWindowScrollTop();
    };
  }, [enabled]);

  return { isKeyboardOpen, viewportStyle };
}
