import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useInRouterContext } from 'react-router-dom';
import { usePresenceStore } from '../../stores/presenceStore.js';
import { PresenceToastCard } from './PresenceToastCard.js';

export const PresenceToastStack: React.FC = () => {
  const inRouter = useInRouterContext();
  const toasts = usePresenceStore((s) => s.connectionToasts);
  const dismissConnectionToast = usePresenceStore((s) => s.dismissConnectionToast);
  const closeBtnRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const lastAnnouncedIdRef = useRef<number>(0);
  const [liveText, setLiveText] = useState('');

  useEffect(() => {
    const latest = toasts[toasts.length - 1];
    if (!latest || latest.id === lastAnnouncedIdRef.current) return;
    lastAnnouncedIdRef.current = latest.id;
    const text = `@${latest.user.username} se conectó. Actions available.`;
    if (typeof document !== 'undefined' && typeof (document as any).ariaNotify === 'function') {
      (document as any).ariaNotify(text);
    } else {
      setLiveText(text);
    }
  }, [toasts]);

  const handleDismiss = useCallback((id: number, wasFocused: boolean) => {
    const current = usePresenceStore.getState().connectionToasts;
    const remaining = current.filter((t) => t.id !== id);
    dismissConnectionToast(id);
    if (wasFocused && remaining.length > 0) {
      requestAnimationFrame(() => closeBtnRefs.current[remaining[0].id]?.focus({ preventScroll: true }));
    }
  }, [dismissConnectionToast]);

  return (
    <div
      role="region"
      aria-label="Avisos de conexión"
      className="fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] inset-x-3 md:inset-x-auto md:top-auto md:bottom-4 md:right-4 z-[90] flex flex-col items-center md:items-end gap-2 pointer-events-none"
    >
      <p className="sr-only">Avisos de conexión</p>
      <div className="sr-only" aria-live="polite">{liveText}</div>
      {toasts.map((item, idx) => (
        <PresenceToastCard
          key={item.id}
          item={item}
          index={idx}
          inRouter={inRouter}
          onDismiss={handleDismiss}
          closeBtnRef={(el) => {
            if (el) closeBtnRefs.current[item.id] = el;
            else delete closeBtnRefs.current[item.id];
          }}
        />
      ))}
    </div>
  );
};
