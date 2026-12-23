import React, { useEffect, useRef } from 'react';
import { useViewActive } from '../contexts/ViewActivityContext.js';

interface Options {
  rootRef: React.RefObject<HTMLElement | null>;
  onLoadMore?: () => void;
  enabled: boolean;
  rootMargin?: string;
}

export function useContainerInfiniteScroll({
  rootRef,
  onLoadMore,
  enabled,
  rootMargin = '200px',
}: Options) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const isViewActive = useViewActive();
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;

  useEffect(() => {
    const root = rootRef.current;
    const sentinel = sentinelRef.current;
    if (!enabled || !isViewActive || !root || !sentinel || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onLoadMoreRef.current?.();
      },
      { root, rootMargin, threshold: 0.05 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [rootRef, enabled, isViewActive, rootMargin]);

  return sentinelRef;
}
