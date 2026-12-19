import { useEffect, useState } from 'react';

export function useMediaQuery(query: string, defaultMatches = true, enabled = true): boolean {
  const getInitial = (): boolean => {
    if (!enabled) return defaultMatches;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return defaultMatches;
    }
    try {
      return window.matchMedia(query).matches;
    } catch {
      return defaultMatches;
    }
  };

  const [matches, setMatches] = useState<boolean>(getInitial);

  useEffect(() => {
    if (!enabled) return;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    let mq: MediaQueryList;
    try {
      mq = window.matchMedia(query);
    } catch {
      return;
    }
    setMatches(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(onChange);
      return () => mq.removeListener(onChange);
    }
  }, [query, enabled]);

  return matches;
}
