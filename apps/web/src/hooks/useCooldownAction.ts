import { useCallback, useRef } from 'react';

export function useCooldownAction(cooldownMs: number) {
  const lastRunRef = useRef<Record<string, number>>({});

  const runIfReady = useCallback(
    (key: string, action: () => void | Promise<unknown>): boolean => {
      const now = Date.now();
      const lastRun = lastRunRef.current[key] ?? -Infinity;
      if (now - lastRun < cooldownMs) return false;
      lastRunRef.current[key] = now;
      void action();
      return true;
    },
    [cooldownMs]
  );

  return { runIfReady };
}
