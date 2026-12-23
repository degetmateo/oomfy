import { isEditableElement, resetWindowScrollTop } from '../hooks/virtualKeyboardHelpers.js';
import {
  forceScrollNudge,
  forceStandaloneWebKitReflow,
  isIOSDevice,
  isMobileNavVisuallyLifted,
  isStandalonePwa,
  isUserTouchScrolling,
  isViewportNudgeActive,
} from './iosStandaloneViewport.js';

let activeRecoveryCancel: (() => void) | null = null;

export function blurActiveEditable(): void {
  if (typeof document === 'undefined') return;
  const active = document.activeElement;
  if (isEditableElement(active) && typeof active.blur === 'function') {
    active.blur();
  }
}

export function snapMobileBottomNav(
  navEl?: HTMLElement | null,
  resetScrollTop = false,
  options?: { forceStandaloneReflow?: boolean }
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (!isEditableElement(document.activeElement)) {
    document.documentElement.style.setProperty('--keyboard-inset-bottom', '0px');
    document.documentElement.style.setProperty('--keyboard-offset-top', '0px');
    document.body.classList.remove('keyboard-open');
  }

  if (!document.querySelector('[data-mobile-chat-room="true"]')) {
    document.documentElement.classList.remove('mobile-chat-room-open');
    document.body.classList.remove('mobile-chat-room-open');
  }

  const standalone = isStandalonePwa();
  const vv = window.visualViewport;
  const nav = navEl || document.querySelector<HTMLElement>('.mobile-bottom-nav');
  const lifted = Boolean(nav && isMobileNavVisuallyLifted(nav));
  const hasWindowOffset = (window.scrollY || 0) > 0 || Boolean(vv && vv.offsetTop > 0);
  if (resetScrollTop && (hasWindowOffset || lifted)) {
    if (standalone || isIOSDevice()) {
      forceScrollNudge(0);
    } else {
      resetWindowScrollTop();
    }
  } else if (!resetScrollTop && vv && vv.offsetTop > 0) {
    forceScrollNudge(window.scrollY || 0);
  }

  if (
    options?.forceStandaloneReflow &&
    standalone &&
    !isEditableElement(document.activeElement) &&
    !isUserTouchScrolling() &&
    (lifted || hasWindowOffset)
  ) {
    forceStandaloneWebKitReflow(resetScrollTop);
  }

  if (!nav) return;
  if (lifted || nav.style.bottom !== '0px' || nav.style.transform !== '') {
    nav.style.bottom = '1px';
    nav.style.transform = 'none';
    void nav.offsetHeight;
    nav.style.bottom = '0px';
    nav.style.transform = '';
  }
}

export function scheduleMobileBottomNavRecovery(options?: {
  navEl?: HTMLElement | null;
  resetScrollTop?: boolean;
  forceStandaloneReflow?: boolean;
}): () => void {
  if (typeof window === 'undefined') return () => {};
  activeRecoveryCancel?.();
  const navEl = options?.navEl ?? null;
  const resetScrollTop = Boolean(options?.resetScrollTop);
  const allowReflow = Boolean(options?.forceStandaloneReflow || isStandalonePwa());
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  let rafId = 0;

  const runSnap = (triggerReflow: boolean) => {
    if (isViewportNudgeActive() || isUserTouchScrolling()) return;
    const nav = navEl || document.querySelector<HTMLElement>('.mobile-bottom-nav');
    const lifted = Boolean(nav && isMobileNavVisuallyLifted(nav));
    snapMobileBottomNav(navEl, resetScrollTop, {
      forceStandaloneReflow: allowReflow && (triggerReflow || lifted),
    });
  };

  if (typeof requestAnimationFrame === 'function') {
    rafId = requestAnimationFrame(() => runSnap(false));
  } else {
    runSnap(false);
  }

  for (const delay of [140, 320, 580, 920]) {
    timers.push(setTimeout(() => runSnap(delay >= 320), delay));
  }

  const vv = window.visualViewport;
  const onViewportEvent = () => {
    if (!vv || isViewportNudgeActive() || isUserTouchScrolling()) return;
    if (vv.height >= window.innerHeight - 60 && !isEditableElement(document.activeElement)) {
      runSnap(true);
    }
  };
  vv?.addEventListener('resize', onViewportEvent);
  vv?.addEventListener('scroll', onViewportEvent);

  const detachTimer = setTimeout(() => {
    vv?.removeEventListener('resize', onViewportEvent);
    vv?.removeEventListener('scroll', onViewportEvent);
  }, 1400);
  timers.push(detachTimer);

  const cancel = () => {
    if (activeRecoveryCancel === cancel) activeRecoveryCancel = null;
    if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
    while (timers.length > 0) {
      const id = timers.pop();
      if (id !== undefined) clearTimeout(id);
    }
    vv?.removeEventListener('resize', onViewportEvent);
    vv?.removeEventListener('scroll', onViewportEvent);
  };
  activeRecoveryCancel = cancel;
  return cancel;
}
