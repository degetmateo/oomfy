import { isEditableElement, resetWindowScrollTop } from '../hooks/virtualKeyboardHelpers.js';

export function blurActiveEditable(): void {
  if (typeof document === 'undefined') return;
  const active = document.activeElement;
  if (isEditableElement(active) && typeof active.blur === 'function') {
    active.blur();
  }
}

export function snapMobileBottomNav(navEl?: HTMLElement | null, resetScrollTop = false): void {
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

  const vv = window.visualViewport;
  if (resetScrollTop) {
    resetWindowScrollTop();
  } else if (vv && vv.offsetTop > 0 && typeof window.scrollTo === 'function') {
    const y = window.scrollY || 0;
    try {
      window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    } catch {
      window.scrollTo(0, y);
    }
  }

  const nav = navEl || document.querySelector<HTMLElement>('.mobile-bottom-nav');
  if (!nav) return;
  nav.style.bottom = '1px';
  nav.style.transform = 'none';
  void nav.offsetHeight;
  nav.style.bottom = '0px';
  nav.style.transform = '';
}

export function scheduleMobileBottomNavRecovery(options?: {
  navEl?: HTMLElement | null;
  resetScrollTop?: boolean;
}): () => void {
  if (typeof window === 'undefined') return () => {};
  const navEl = options?.navEl ?? null;
  const resetScrollTop = Boolean(options?.resetScrollTop);
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  let rafId = 0;

  const runSnap = () => snapMobileBottomNav(navEl, resetScrollTop);

  if (typeof requestAnimationFrame === 'function') {
    rafId = requestAnimationFrame(runSnap);
  } else {
    runSnap();
  }

  for (const delay of [120, 300, 550]) {
    timers.push(setTimeout(runSnap, delay));
  }

  const vv = window.visualViewport;
  const onViewportEvent = () => {
    if (!vv) return;
    if (vv.height >= window.innerHeight - 60 && !isEditableElement(document.activeElement)) {
      runSnap();
    }
  };
  vv?.addEventListener('resize', onViewportEvent);
  vv?.addEventListener('scroll', onViewportEvent);

  const detachTimer = setTimeout(() => {
    vv?.removeEventListener('resize', onViewportEvent);
    vv?.removeEventListener('scroll', onViewportEvent);
  }, 800);
  timers.push(detachTimer);

  return () => {
    if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
    while (timers.length > 0) {
      const id = timers.pop();
      if (id !== undefined) clearTimeout(id);
    }
    vv?.removeEventListener('resize', onViewportEvent);
    vv?.removeEventListener('scroll', onViewportEvent);
  };
}
