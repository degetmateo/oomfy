import React, { useEffect, useRef, useState } from 'react';
import { clearTimerList, isEditableElement, resetWindowScrollTop } from './virtualKeyboardHelpers.js';
import { blurActiveEditable } from '../utils/mobileViewportReset.js';
import {
  forceScrollNudge,
  forceStandaloneWebKitReflow,
  isStandalonePwa,
  isUserTouchScrolling,
  isViewportNudgeActive,
} from '../utils/iosStandaloneViewport.js';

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
    if (isStandalonePwa()) forceScrollNudge(0);
    else resetWindowScrollTop();

    let rafId = 0;
    let hadKeyboardOpen = false;
    const focusTimers: Array<ReturnType<typeof setTimeout>> = [];
    const blurTimers: Array<ReturnType<typeof setTimeout>> = [];

    const sync = (forceNotify = false) => {
      const vv = window.visualViewport;
      const layoutHeight = window.innerHeight || 0;
      const vvHeight = vv ? Math.round(vv.height) : layoutHeight;
      const vvOffsetTop = vv ? Math.max(0, Math.round(vv.offsetTop || 0)) : 0;
      const editableActive = isEditableElement(document.activeElement);
      const standalone = isStandalonePwa();

      if (!editableActive && vvHeight > baselineHeightRef.current) {
        baselineHeightRef.current = vvHeight;
      }

      const visualDelta = Math.max(0, layoutHeight - vvHeight);
      const contentDelta = Math.max(0, baselineHeightRef.current - vvHeight);
      const nextKeyboardOpen = editableActive
        ? visualDelta > 60 || contentDelta > 100
        : hadKeyboardOpen && (visualDelta > 140 || contentDelta > 140);
      const useInlineBox =
        Boolean(vv) &&
        vvHeight > 0 &&
        (nextKeyboardOpen || (editableActive && (visualDelta > 2 || vvOffsetTop > 1)));
      const nextStyle: React.CSSProperties = useInlineBox
        ? { top: `${vvOffsetTop}px`, height: `${vvHeight}px`, bottom: 'auto' }
        : DEFAULT_STYLE;

      const wasKeyboardOpen = prevStateRef.current.keyboardOpen;
      const prevHeight = prevStateRef.current.height;
      prevStateRef.current = { keyboardOpen: nextKeyboardOpen, height: vvHeight };
      if (nextKeyboardOpen) hadKeyboardOpen = true;

      if (wasKeyboardOpen && !nextKeyboardOpen) {
        hadKeyboardOpen = false;
        if (standalone) forceStandaloneWebKitReflow(true);
        else resetWindowScrollTop();
      }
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
      for (const delay of [60, 180, 350, 550]) {
        focusTimers.push(setTimeout(() => sync(true), delay));
      }
    };

    const onFocusOut = () => {
      clearTimerList(focusTimers);
      clearTimerList(blurTimers);
      const settle = (triggerReflow: boolean) => {
        if (!isEditableElement(document.activeElement) && !isUserTouchScrolling()) {
          const hasOffset = (window.scrollY || 0) > 0 || (window.visualViewport?.offsetTop || 0) > 0;
          if (hadKeyboardOpen || hasOffset) {
            if (isStandalonePwa()) {
              if (triggerReflow) forceStandaloneWebKitReflow(true);
              else forceScrollNudge(0);
            } else {
              resetWindowScrollTop();
            }
          }
        }
        sync();
      };
      blurTimers.push(
        setTimeout(() => settle(false), 100),
        setTimeout(() => settle(true), 260),
        setTimeout(() => settle(false), 480),
        setTimeout(() => settle(true), 780)
      );
    };

    const onOrientationChange = () => {
      baselineHeightRef.current = window.innerHeight || 0;
      sync();
      scheduleRafSync();
    };

    baselineHeightRef.current = Math.max(
      baselineHeightRef.current,
      window.innerHeight || 0,
      window.visualViewport ? Math.round(window.visualViewport.height) : 0
    );
    sync();

    const vv = window.visualViewport;
    const onVvEvent = () => { if (!isViewportNudgeActive()) sync(); };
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
      if (isStandalonePwa()) forceScrollNudge(0);
      else resetWindowScrollTop();
    };
  }, [enabled]);

  return { isKeyboardOpen, viewportStyle };
}
