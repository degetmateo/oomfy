import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useInRouterContext } from 'react-router-dom';
import { useInAppNotificationStore } from '../../stores/inAppNotificationStore.js';
import { InAppNotificationToastCard } from './InAppNotificationToastCard.js';

export const InAppNotificationToastStack: React.FC = () => {
  const inRouter = useInRouterContext();
  const toasts = useInAppNotificationStore((s) => s.toasts);
  const dismissToast = useInAppNotificationStore((s) => s.dismissToast);
  const closeBtnRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const lastAnnouncedIdRef = useRef<number>(0);
  const [liveText, setLiveText] = useState('');

  useEffect(() => {
    const latest = toasts[toasts.length - 1];
    if (!latest || latest.id === lastAnnouncedIdRef.current) return;
    lastAnnouncedIdRef.current = latest.id;
    const text = latest.body
      ? `${latest.title}: ${latest.body}. Actions available.`
      : `${latest.title}. Actions available.`;
    if (typeof document !== 'undefined' && typeof (document as any).ariaNotify === 'function') {
      (document as any).ariaNotify(text);
    } else {
      setLiveText(text);
    }
  }, [toasts]);

  const handleDismiss = useCallback((id: number, wasFocused: boolean) => {
    const remaining = useInAppNotificationStore.getState().toasts.filter((t) => t.id !== id);
    dismissToast(id);
    if (wasFocused && remaining.length > 0) {
      requestAnimationFrame(() => closeBtnRefs.current[remaining[0].id]?.focus({ preventScroll: true }));
    }
  }, [dismissToast]);

  return (
    <div
      role="region"
      aria-label="Notificaciones recientes"
      className="fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] inset-x-3 md:inset-x-auto md:top-4 md:right-4 z-[95] flex flex-col items-center md:items-end gap-2 pointer-events-none"
    >
      <p className="sr-only">Notificaciones recientes</p>
      <div className="sr-only" aria-live="polite">{liveText}</div>
      {toasts.map((item, idx) => (
        <InAppNotificationToastCard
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
