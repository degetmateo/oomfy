let listenersAttached = false;
let cachedHintSupport: boolean | null = null;

export function supportsPopoverHint(): boolean {
  if (cachedHintSupport !== null) return cachedHintSupport;
  if (typeof document === 'undefined' || !('popover' in HTMLElement.prototype)) {
    cachedHintSupport = false;
    return false;
  }
  try {
    const probe = document.createElement('div');
    probe.popover = 'hint';
    cachedHintSupport = probe.popover === 'hint';
  } catch {
    cachedHintSupport = false;
  }
  return cachedHintSupport;
}

function syncAriaExpanded(targetId: string, expanded: boolean): void {
  const trigger = document.querySelector<HTMLElement>(
    `[popovertarget="${targetId}"], [interestfor="${targetId}"]`
  );
  if (trigger) trigger.setAttribute('aria-expanded', expanded ? 'true' : 'false');
}

export function ensureBadgeTooltipListeners(): void {
  if (listenersAttached || typeof document === 'undefined') return;
  listenersAttached = true;

  document.addEventListener(
    'beforetoggle',
    (ev) => {
      const target = ev.target;
      if (!(target instanceof HTMLElement) || !target.classList.contains('oomfy-badge-tooltip')) return;
      if (!supportsPopoverHint() && target.getAttribute('popover') === 'hint') {
        target.setAttribute('popover', 'auto');
      }
    },
    true
  );

  document.addEventListener(
    'toggle',
    (ev) => {
      const target = ev.target as (HTMLElement & { newState?: string }) | null;
      const newState = (ev as unknown as { newState?: string }).newState;
      if (!target || !target.id || !target.classList.contains('oomfy-badge-tooltip')) return;
      syncAriaExpanded(target.id, newState === 'open');
    },
    true
  );
}
