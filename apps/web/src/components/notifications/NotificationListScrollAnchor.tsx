import React from 'react';
import { findVisibleScrollAnchor, pickVisibleScrollAnchor } from '../../utils/scrollAnchor.js';

interface Props {
  firstId: string | null;
  idsCount: number;
  idsSignature: string;
  isActive: boolean;
  listRef: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}

type Snapshot =
  | { mode: 'top' }
  | { mode: 'anchor'; anchorId: string; anchorTop: number }
  | null;

function safeScrollToTop(): void {
  if (typeof window === 'undefined' || typeof window.scrollTo !== 'function') return;
  try {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  } catch {
    window.scrollTo(0, 0);
  }
}

function safeScrollBy(delta: number): void {
  if (typeof window === 'undefined' || Math.abs(delta) <= 0.5) return;
  if (typeof window.scrollBy === 'function') {
    window.scrollBy(0, delta);
  } else if (typeof window.scrollTo === 'function') {
    const nextY = (window.scrollY || 0) + delta;
    try {
      window.scrollTo({ top: nextY, behavior: 'instant' as ScrollBehavior });
    } catch {
      window.scrollTo(0, nextY);
    }
  }
}

/**
 * Preserves scroll position at top (y <= 24) when new notifications arrive,
 * or anchors the currently visible notification row when scrolled down.
 */
export class NotificationListScrollAnchor extends React.Component<Props> {
  private cleanupGuard: (() => void) | null = null;

  public getSnapshotBeforeUpdate(prevProps: Props): Snapshot {
    if (!this.props.isActive || !prevProps.isActive) return null;
    if (prevProps.idsCount === 0 || this.props.idsCount === 0) return null;
    if (!prevProps.firstId || !this.props.firstId) return null;

    const headChanged =
      prevProps.firstId !== this.props.firstId &&
      this.props.idsSignature.includes(prevProps.firstId);

    if (!headChanged) return null;

    const y = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
    if (y <= 24) {
      return { mode: 'top' };
    }

    const anchor = pickVisibleScrollAnchor(this.props.listRef.current);
    if (!anchor) return null;
    return { mode: 'anchor', anchorId: anchor.anchorId, anchorTop: anchor.anchorTop };
  }

  public componentDidUpdate(_prevProps: Props, _prevState: unknown, snapshot: Snapshot): void {
    if (!snapshot || !this.props.isActive) return;

    this.cleanupGuard?.();
    this.cleanupGuard = null;

    if (snapshot.mode === 'top') {
      if (typeof window !== 'undefined' && (window.scrollY || 0) !== 0) {
        safeScrollToTop();
      }
      return;
    }

    const container = this.props.listRef.current;
    if (!container) return;

    const adjustAnchor = () => {
      const anchorEl = findVisibleScrollAnchor(container, snapshot.anchorId);
      if (!anchorEl) return;
      const rect = anchorEl.getBoundingClientRect();
      if (rect.height <= 0) return;
      const delta = rect.top - snapshot.anchorTop;
      safeScrollBy(delta);
    };

    adjustAnchor();

    if (typeof ResizeObserver === 'undefined' || typeof window === 'undefined') return;
    let active = true;
    const stopGuard = () => {
      if (!active) return;
      active = false;
      observer.disconnect();
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, stopGuard));
    };

    const observer = new ResizeObserver(() => {
      if (active) adjustAnchor();
    });
    observer.observe(container);

    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    events.forEach((ev) => window.addEventListener(ev, stopGuard, { passive: true, once: true }));
    const timer = setTimeout(stopGuard, 1500);
    this.cleanupGuard = stopGuard;
  }

  public componentWillUnmount(): void {
    this.cleanupGuard?.();
    this.cleanupGuard = null;
  }

  public render(): React.ReactNode {
    return this.props.children;
  }
}
