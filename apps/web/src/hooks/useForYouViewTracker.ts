import { useCallback, useEffect, useRef } from 'react';
import { LIMITS } from '@oomfy/shared';
import { ApiClient } from '../services/api.js';

interface UseForYouViewTrackerOptions {
  enabled: boolean;
  postCount: number;
}

export function useForYouViewTracker({ enabled, postCount }: UseForYouViewTrackerOptions) {
  const containerRef = useRef<HTMLDivElement>(null);
  const enteredAtRef = useRef(new Map<string, number>());
  const pendingRef = useRef(new Map<string, number>());
  const sentRef = useRef(new Set<string>());

  const flush = useCallback(() => {
    const now = Date.now();
    for (const [id, enteredAt] of enteredAtRef.current.entries()) {
      const dwell = Math.min(300_000, Math.max(0, now - enteredAt));
      const prev = pendingRef.current.get(id) ?? 0;
      if (dwell > prev) pendingRef.current.set(id, dwell);
      enteredAtRef.current.set(id, now);
    }

    const batch = Array.from(pendingRef.current.entries())
      .filter(([id]) => !sentRef.current.has(id))
      .slice(0, LIMITS.TIMELINE_VIEWS_BATCH_MAX)
      .map(([publication_id, dwell_ms]) => ({ publication_id, dwell_ms }));

    if (batch.length === 0) return;
    for (const item of batch) {
      pendingRef.current.delete(item.publication_id);
      sentRef.current.add(item.publication_id);
    }
    ApiClient.post('/timeline/views', { items: batch }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === 'undefined') return;
    const container = containerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const now = Date.now();
        for (const entry of entries) {
          const id = entry.target.getAttribute('data-feed-post-id');
          if (!id || sentRef.current.has(id)) continue;
          if (entry.isIntersecting) {
            if (!enteredAtRef.current.has(id)) enteredAtRef.current.set(id, now);
          } else if (enteredAtRef.current.has(id)) {
            const dwell = Math.min(300_000, Math.max(0, now - enteredAtRef.current.get(id)!));
            enteredAtRef.current.delete(id);
            pendingRef.current.set(id, Math.max(pendingRef.current.get(id) ?? 0, dwell));
            if (pendingRef.current.size >= 10) flush();
          }
        }
      },
      { threshold: 0.5 }
    );

    container.querySelectorAll<HTMLElement>('[data-feed-post-id]').forEach((el) => observer.observe(el));
    const timer = setInterval(flush, 5000);
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onHide);

    return () => {
      observer.disconnect();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, [enabled, postCount, flush]);

  return containerRef;
}
