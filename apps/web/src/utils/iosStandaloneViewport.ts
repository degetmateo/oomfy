import { isEditableElement } from '../hooks/virtualKeyboardHelpers.js';

let lastReflowAt = 0;
let nudgeActive = false;
let touchActive = false;
let touchListenersAttached = false;

function ensureTouchTracker(): void {
  if (touchListenersAttached || typeof window === 'undefined') return;
  touchListenersAttached = true;
  window.addEventListener('touchstart', () => { touchActive = true; }, { passive: true });
  const endTouch = () => { touchActive = false; };
  window.addEventListener('touchend', endTouch, { passive: true });
  window.addEventListener('touchcancel', endTouch, { passive: true });
}

export function isViewportNudgeActive(): boolean {
  return nudgeActive;
}

export function isUserTouchScrolling(): boolean {
  ensureTouchTracker();
  return touchActive;
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav?.standalone === true) return true;
  if (typeof window.matchMedia !== 'function') return false;
  return (
    Boolean(window.matchMedia('(display-mode: standalone)')?.matches) ||
    Boolean(window.matchMedia('(display-mode: fullscreen)')?.matches)
  );
}

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iP(ad|hone|od)/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
}

export function forceScrollNudge(targetY: number): void {
  if (typeof window === 'undefined' || typeof window.scrollTo !== 'function') return;
  const normalizedTarget = Math.max(0, Math.round(targetY));
  const nudgeY = normalizedTarget > 0 ? normalizedTarget - 1 : 1;
  const scrollInstant = (top: number) => {
    try {
      window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
    } catch {
      window.scrollTo(0, top);
    }
  };
  nudgeActive = true;
  try {
    scrollInstant(nudgeY);
    scrollInstant(normalizedTarget);
  } finally {
    nudgeActive = false;
  }
}

export function forceStandaloneWebKitReflow(resetScrollTop: boolean): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (isEditableElement(document.activeElement) || isUserTouchScrolling()) return false;

  const now = Date.now();
  if (now >= lastReflowAt && now - lastReflowAt < 180) return false;
  lastReflowAt = now;

  const targetY = resetScrollTop ? 0 : Math.max(0, Math.round(window.scrollY || 0));
  const scrollers = Array.from(
    document.querySelectorAll<HTMLElement>('.chat-scroll-container, [data-mobile-chat-inbox="true"] .overflow-y-auto')
  ).map((el) => ({ el, scrollTop: el.scrollTop }));

  const root = document.getElementById('root') || document.body;
  if (root) {
    const prevDisplay = root.style.display;
    try {
      root.style.display = 'none';
      void root.offsetHeight;
    } finally {
      root.style.display = prevDisplay;
    }
  }

  forceScrollNudge(targetY);

  for (const { el, scrollTop } of scrollers) {
    if (el.isConnected) el.scrollTop = scrollTop;
  }

  return true;
}

export function isMobileNavVisuallyLifted(nav: HTMLElement): boolean {
  if (typeof window === 'undefined') return false;
  const rect = nav.getBoundingClientRect();
  if (rect.height <= 0) return false;
  const vv = window.visualViewport;
  const expectedBottom = vv
    ? Math.round(vv.height + (vv.offsetTop || 0))
    : Math.round(window.innerHeight || 0);
  return expectedBottom > 0 && rect.bottom < expectedBottom - 8;
}
