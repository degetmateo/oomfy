import { useEffect } from 'react';

const NON_KEYBOARD_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'color',
  'button',
  'submit',
  'reset',
  'file',
]);

function isEditableElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') {
    const type = (el as HTMLInputElement).type?.toLowerCase() || 'text';
    return !NON_KEYBOARD_INPUT_TYPES.has(type);
  }
  return el.isContentEditable;
}

function resetLockedChatScroll(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const chatContainer = document.querySelector<HTMLElement>('.mobile-chat-container');
  const hasVisibleChat =
    Boolean(chatContainer) &&
    !chatContainer?.classList.contains('hidden') &&
    !chatContainer?.closest('.spa-view-inactive');
  if (hasVisibleChat && (window.scrollY || 0) !== 0 && typeof window.scrollTo === 'function') {
    try {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    } catch {
      window.scrollTo(0, 0);
    }
  }
}

export function useVirtualKeyboard(): void {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isMobile =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(max-width: 768px)').matches
        : true;
    if (!isMobile) return;

    const focusTimers: Array<ReturnType<typeof setTimeout>> = [];
    const blurTimers: Array<ReturnType<typeof setTimeout>> = [];
    let hadKeyboardHeight = false;
    let isDismissing = false;

    const clearTimerList = (list: Array<ReturnType<typeof setTimeout>>) => {
      while (list.length > 0) {
        const id = list.pop();
        if (id !== undefined) clearTimeout(id);
      }
    };

    const resetKeyboardLayout = (forceScrollReset = false) => {
      document.documentElement.style.setProperty('--keyboard-inset-bottom', '0px');
      document.documentElement.style.setProperty('--keyboard-offset-top', '0px');
      document.body.classList.remove('keyboard-open');
      if (forceScrollReset) {
        resetLockedChatScroll();
      }
    };

    const updateKeyboardInset = () => {
      const viewport = window.visualViewport;
      if (!viewport) return;

      const offsetTop = Math.max(0, Math.round(viewport.offsetTop || 0));
      const heightDiff = Math.max(0, Math.round(window.innerHeight - viewport.height - offsetTop));

      if (isDismissing) {
        if (heightDiff <= 80) {
          isDismissing = false;
          hadKeyboardHeight = false;
          resetKeyboardLayout(true);
        }
        return;
      }

      if (heightDiff > 80) {
        hadKeyboardHeight = true;
        document.documentElement.style.setProperty('--keyboard-inset-bottom', `${heightDiff}px`);
        document.documentElement.style.setProperty('--keyboard-offset-top', `${offsetTop}px`);
        document.body.classList.add('keyboard-open');
      } else {
        document.documentElement.style.setProperty('--keyboard-inset-bottom', '0px');
        document.documentElement.style.setProperty('--keyboard-offset-top', '0px');
        const stillEditable = isEditableElement(document.activeElement);
        if (!stillEditable || hadKeyboardHeight) {
          hadKeyboardHeight = false;
          document.body.classList.remove('keyboard-open');
          if (!stillEditable) {
            resetLockedChatScroll();
          }
        }
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as Element | null;
      if (!isEditableElement(target)) return;

      clearTimerList(blurTimers);
      clearTimerList(focusTimers);
      isDismissing = false;
      document.body.classList.add('keyboard-open');
      updateKeyboardInset();
      focusTimers.push(setTimeout(updateKeyboardInset, 100));
      focusTimers.push(setTimeout(updateKeyboardInset, 300));
    };

    const handleFocusOut = () => {
      clearTimerList(focusTimers);
      clearTimerList(blurTimers);

      blurTimers.push(
        setTimeout(() => {
          if (!isEditableElement(document.activeElement)) {
            isDismissing = true;
            hadKeyboardHeight = false;
            resetKeyboardLayout(true);
          }
        }, 100)
      );

      blurTimers.push(
        setTimeout(() => {
          if (!isEditableElement(document.activeElement)) {
            resetKeyboardLayout(true);
          }
        }, 250)
      );

      blurTimers.push(
        setTimeout(() => {
          if (!isEditableElement(document.activeElement)) {
            resetKeyboardLayout(true);
          }
        }, 550)
      );

      blurTimers.push(
        setTimeout(() => {
          isDismissing = false;
          updateKeyboardInset();
        }, 650)
      );
    };

    const handleOrientationChange = () => {
      clearTimerList(focusTimers);
      clearTimerList(blurTimers);
      isDismissing = false;
      hadKeyboardHeight = false;
      if (!isEditableElement(document.activeElement)) {
        resetKeyboardLayout(true);
      } else {
        updateKeyboardInset();
      }
    };

    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', updateKeyboardInset);
    viewport?.addEventListener('scroll', updateKeyboardInset);
    window.addEventListener('resize', updateKeyboardInset);
    window.addEventListener('orientationchange', handleOrientationChange);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);

    return () => {
      clearTimerList(focusTimers);
      clearTimerList(blurTimers);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      viewport?.removeEventListener('resize', updateKeyboardInset);
      viewport?.removeEventListener('scroll', updateKeyboardInset);
      window.removeEventListener('resize', updateKeyboardInset);
      window.removeEventListener('orientationchange', handleOrientationChange);
      resetKeyboardLayout(false);
    };
  }, []);
}
