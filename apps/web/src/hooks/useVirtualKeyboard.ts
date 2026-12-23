import { useEffect } from 'react';
import { clearTimerList, isEditableElement, resetLockedChatScroll } from './virtualKeyboardHelpers.js';
import { isStandalonePwa } from '../utils/iosStandaloneViewport.js';
import { snapMobileBottomNav } from '../utils/mobileViewportReset.js';

export function useVirtualKeyboard(): void {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 768px)') : null;
    let isMobile = mq ? mq.matches : true;
    const focusTimers: Array<ReturnType<typeof setTimeout>> = [];
    const blurTimers: Array<ReturnType<typeof setTimeout>> = [];
    let baselineHeight = window.innerHeight || 0;
    let hadKeyboardHeight = false;
    let isDismissing = false;

    const resetKeyboardLayout = (forceScrollReset = false) => {
      document.documentElement.style.setProperty('--keyboard-inset-bottom', '0px');
      document.documentElement.style.setProperty('--keyboard-offset-top', '0px');
      document.body.classList.remove('keyboard-open');
      if (forceScrollReset) {
        resetLockedChatScroll();
        if (!document.documentElement.classList.contains('mobile-chat-room-open')) {
          snapMobileBottomNav(null, false, { forceStandaloneReflow: isStandalonePwa() });
        }
      }
    };

    const updateKeyboardInset = () => {
      if (!isMobile) return;
      const viewport = window.visualViewport;
      const vvHeight = viewport ? viewport.height : window.innerHeight;
      const offsetTop = viewport ? Math.max(0, Math.round(viewport.offsetTop || 0)) : 0;
      const editableActive = isEditableElement(document.activeElement);
      if (!editableActive && vvHeight > baselineHeight) baselineHeight = vvHeight;
      if (!viewport) return;

      const heightDiff = Math.max(0, Math.round(window.innerHeight - viewport.height - offsetTop));
      const contentShrink = Math.max(0, Math.round(baselineHeight - viewport.height));

      if (isDismissing) {
        if (heightDiff <= 80 && contentShrink <= 100) {
          isDismissing = false;
          hadKeyboardHeight = false;
          resetKeyboardLayout(true);
        }
        return;
      }

      if (heightDiff > 80 || (contentShrink > 100 && editableActive)) {
        hadKeyboardHeight = true;
        document.documentElement.style.setProperty('--keyboard-inset-bottom', `${heightDiff}px`);
        document.documentElement.style.setProperty('--keyboard-offset-top', `${offsetTop}px`);
        document.body.classList.add('keyboard-open');
      } else {
        document.documentElement.style.setProperty('--keyboard-inset-bottom', '0px');
        document.documentElement.style.setProperty('--keyboard-offset-top', '0px');
        if (!editableActive || hadKeyboardHeight) {
          hadKeyboardHeight = false;
          document.body.classList.remove('keyboard-open');
          if (!editableActive) resetLockedChatScroll();
        }
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (!isMobile || !isEditableElement(e.target as Element | null)) return;
      clearTimerList(blurTimers);
      clearTimerList(focusTimers);
      isDismissing = false;
      document.body.classList.add('keyboard-open');
      updateKeyboardInset();
      focusTimers.push(setTimeout(updateKeyboardInset, 100), setTimeout(updateKeyboardInset, 300));
    };

    const handleFocusOut = () => {
      if (!isMobile) return;
      clearTimerList(focusTimers);
      clearTimerList(blurTimers);
      const settle = (dismissing: boolean) => {
        if (isEditableElement(document.activeElement)) return;
        if (dismissing) isDismissing = true;
        hadKeyboardHeight = false;
        resetKeyboardLayout(true);
      };
      blurTimers.push(setTimeout(() => settle(true), 100), setTimeout(() => settle(false), 250), setTimeout(() => settle(false), 550));
      if (isStandalonePwa()) {
        blurTimers.push(setTimeout(() => settle(false), 850));
      }
      blurTimers.push(setTimeout(() => { isDismissing = false; updateKeyboardInset(); }, 650));
    };

    const handleOrientationChange = () => {
      clearTimerList(focusTimers);
      clearTimerList(blurTimers);
      isDismissing = false;
      hadKeyboardHeight = false;
      baselineHeight = window.innerHeight || 0;
      if (!isMobile || !isEditableElement(document.activeElement)) resetKeyboardLayout(true);
      else updateKeyboardInset();
    };

    const handleMediaChange = (e: MediaQueryListEvent) => {
      isMobile = e.matches;
      if (!isMobile) resetKeyboardLayout(false);
      else updateKeyboardInset();
    };

    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', updateKeyboardInset);
    viewport?.addEventListener('scroll', updateKeyboardInset);
    window.addEventListener('resize', updateKeyboardInset);
    window.addEventListener('orientationchange', handleOrientationChange);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    if (mq && typeof mq.addEventListener === 'function') mq.addEventListener('change', handleMediaChange);
    else if (mq && typeof mq.addListener === 'function') mq.addListener(handleMediaChange);

    return () => {
      clearTimerList(focusTimers);
      clearTimerList(blurTimers);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      viewport?.removeEventListener('resize', updateKeyboardInset);
      viewport?.removeEventListener('scroll', updateKeyboardInset);
      window.removeEventListener('resize', updateKeyboardInset);
      window.removeEventListener('orientationchange', handleOrientationChange);
      if (mq && typeof mq.removeEventListener === 'function') mq.removeEventListener('change', handleMediaChange);
      else if (mq && typeof mq.removeListener === 'function') mq.removeListener(handleMediaChange);
      resetKeyboardLayout(false);
    };
  }, []);
}
