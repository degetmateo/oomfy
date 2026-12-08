import React, { useEffect, useRef, useState } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { X } from 'lucide-react';
import { ConnectionToastItem, usePresenceStore } from '../../stores/presenceStore.js';
import { PixelAvatar } from './PixelAvatar.js';

const supportsManualPopover =
  typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;

const PresenceToastCard: React.FC<{
  item: ConnectionToastItem;
  index: number;
  inRouter: boolean;
  onDismiss: (id: number, wasFocused: boolean) => void;
  closeBtnRef: (el: HTMLButtonElement | null) => void;
}> = ({ item, index, inRouter, onDismiss, closeBtnRef }) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const el = cardRef.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null;
    if (!el || !supportsManualPopover || typeof el.showPopover !== 'function') return;
    try {
      if (!el.matches(':popover-open')) el.showPopover();
    } catch {
      /* ignore in environments without top-layer support */
    }
    return () => {
      try {
        if (typeof el.hidePopover === 'function' && el.matches(':popover-open')) el.hidePopover();
      } catch {
        /* ignore */
      }
    };
  }, []);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => onDismiss(item.id, false), 5500);
    return () => window.clearTimeout(timer);
  }, [item.id, paused, onDismiss]);

  const handleCloseClick = () => {
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    const wasFocused = Boolean(active && cardRef.current?.contains(active));
    onDismiss(item.id, wasFocused);
  };

  return (
    <div
      ref={cardRef}
      {...(supportsManualPopover ? ({ popover: 'manual' } as any) : {})}
      style={{ '--toast-index': index } as React.CSSProperties}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!cardRef.current?.contains(e.relatedTarget as Node | null)) setPaused(false);
      }}
      className="oomfy-presence-toast pointer-events-auto w-72 max-w-[calc(100vw-1.5rem)] bg-dark-bg border-2 border-brand-500 shadow-pixel px-3 py-2.5 flex items-center justify-between gap-2.5 font-mono text-xs"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div className="relative flex-shrink-0">
          <PixelAvatar src={item.user.icon_url} username={item.user.username} sizeClass="w-8 h-8" />
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 bg-brand-400 border border-dark-bg absolute -bottom-0.5 -right-0.5"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-white truncate">@{item.user.username} se conectó</p>
          {inRouter ? (
            <Link
              to={`/${item.user.username}`}
              onClick={() => onDismiss(item.id, false)}
              className="text-[11px] text-brand-400 hover:underline inline-block mt-0.5"
            >
              Ver perfil
            </Link>
          ) : (
            <span className="text-[11px] text-dark-muted">{item.user.name}</span>
          )}
        </div>
      </div>

      <button
        ref={closeBtnRef}
        type="button"
        {...(supportsManualPopover ? ({ popovertargetaction: 'hide' } as any) : {})}
        onClick={handleCloseClick}
        aria-label={`Cerrar aviso de conexión de @${item.user.username}`}
        className="p-1 text-dark-muted hover:text-white flex-shrink-0"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};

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

  const handleDismiss = (id: number, wasFocused: boolean) => {
    const remaining = toasts.filter((t) => t.id !== id);
    dismissConnectionToast(id);
    if (wasFocused && remaining.length > 0) {
      requestAnimationFrame(() => closeBtnRefs.current[remaining[0].id]?.focus({ preventScroll: true }));
    }
  };

  return (
    <div role="region" aria-label="Avisos de conexión" className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 pointer-events-none">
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
