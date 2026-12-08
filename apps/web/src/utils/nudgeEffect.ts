let activeTimer: ReturnType<typeof setTimeout> | null = null;

export function triggerNudgeShake(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return false;
  }

  const target = (document.querySelector('[data-oomfy-nudge-target]') as HTMLElement | null) || document.body;
  if (!target) return false;

  if (activeTimer) {
    clearTimeout(activeTimer);
    activeTimer = null;
  }

  target.classList.remove('oomfy-nudge-active');
  void target.offsetWidth;
  target.classList.add('oomfy-nudge-active');

  const cleanup = () => {
    target.classList.remove('oomfy-nudge-active');
    target.removeEventListener('animationend', onAnimEnd);
    if (activeTimer) {
      clearTimeout(activeTimer);
      activeTimer = null;
    }
  };

  const onAnimEnd = (e: AnimationEvent) => {
    if (e.target === target) cleanup();
  };

  target.addEventListener('animationend', onAnimEnd);
  activeTimer = setTimeout(cleanup, 600);
  return true;
}
