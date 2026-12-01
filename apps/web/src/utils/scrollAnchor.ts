export interface VisibleScrollAnchor {
  anchorId: string;
  anchorTop: number;
}

const DEFAULT_HEADER_OFFSET_PX = 64;

export function isInsideHiddenSubtree(el: HTMLElement, stopAt: HTMLElement | null): boolean {
  let curr: HTMLElement | null = el.parentElement;
  while (curr && curr !== stopAt) {
    if (
      curr.classList.contains('spa-tab-panel-inactive') ||
      curr.classList.contains('spa-view-inactive') ||
      curr.getAttribute('aria-hidden') === 'true' ||
      (curr as any).inert === true ||
      curr.hasAttribute('inert')
    ) {
      return true;
    }
    curr = curr.parentElement;
  }
  return false;
}

function readAnchorId(el: HTMLElement): string | null {
  return el.getAttribute('data-scroll-anchor') || el.getAttribute('data-feed-post-id');
}

export function pickVisibleScrollAnchor(
  container: HTMLElement | null,
  headerOffset = DEFAULT_HEADER_OFFSET_PX
): VisibleScrollAnchor | null {
  if (!container) return null;

  if (typeof document !== 'undefined' && typeof document.elementFromPoint === 'function') {
    const containerRect = container.getBoundingClientRect();
    if (containerRect.width > 0 && containerRect.height > 0) {
      const probeX = Math.max(1, Math.round(containerRect.left + containerRect.width / 2));
      const probeY = Math.max(1, Math.round(headerOffset + 8));
      const hit = document.elementFromPoint(probeX, probeY);
      const candidate = hit?.closest?.('[data-scroll-anchor], [data-feed-post-id]') as HTMLElement | null;
      if (candidate && container.contains(candidate) && !isInsideHiddenSubtree(candidate, container)) {
        const rect = candidate.getBoundingClientRect();
        const anchorId = readAnchorId(candidate);
        if (anchorId && rect.height > 0 && rect.bottom > headerOffset) {
          return { anchorId, anchorTop: rect.top };
        }
      }
    }
  }

  const candidates = container.querySelectorAll<HTMLElement>('[data-scroll-anchor], [data-feed-post-id]');
  for (const el of Array.from(candidates)) {
    if (isInsideHiddenSubtree(el, container)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) continue;
    if (rect.bottom > headerOffset) {
      const anchorId = readAnchorId(el);
      if (anchorId) {
        return { anchorId, anchorTop: rect.top };
      }
    }
  }
  return null;
}

export function findVisibleScrollAnchor(
  container: HTMLElement | null,
  anchorId: string
): HTMLElement | null {
  if (!container || !anchorId) return null;
  const candidates = container.querySelectorAll<HTMLElement>('[data-scroll-anchor], [data-feed-post-id]');
  for (const el of Array.from(candidates)) {
    if (isInsideHiddenSubtree(el, container)) continue;
    if (readAnchorId(el) === anchorId) {
      return el;
    }
  }
  return null;
}
