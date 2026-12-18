import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { ConnectionToastItem } from '../../stores/presenceStore.js';
import { PixelAvatar } from './PixelAvatar.js';
import { useToastSwipeDismiss } from './useToastSwipeDismiss.js';

const supportsManualPopover = typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;

interface PresenceToastCardProps {
  item: ConnectionToastItem;
  index: number;
  inRouter: boolean;
  onDismiss: (id: number, wasFocused: boolean) => void;
  closeBtnRef: (el: HTMLButtonElement | null) => void;
}

export const PresenceToastCard: React.FC<PresenceToastCardProps> = ({
  item, index, inRouter, onDismiss, closeBtnRef,
}) => {
  const toastId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);

  const dismissNow = useCallback(() => onDismiss(item.id, false), [item.id, onDismiss]);
  const { dragX, dragY, isDragging, swipeHandlers, consumeSwiped, reset } = useToastSwipeDismiss({
    onDismiss: dismissNow,
    onDragChange: setPaused,
  });

  useEffect(() => {
    const el = cardRef.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null;
    if (!el || !supportsManualPopover || typeof el.showPopover !== 'function') return;
    try {
      if (!el.matches(':popover-open')) el.showPopover();
    } catch { /* ignore in environments without top-layer support */ }
    return () => {
      try {
        if (typeof el.hidePopover === 'function' && el.matches(':popover-open')) el.hidePopover();
      } catch { /* ignore */ }
    };
  }, []);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(dismissNow, 5500);
    return () => window.clearTimeout(timer);
  }, [dismissNow, paused]);

  const handleCloseClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    onDismiss(item.id, Boolean(active && cardRef.current?.contains(active)));
  };

  const handleBodyClick = (e: React.MouseEvent) => {
    if (consumeSwiped() || (e.target as HTMLElement | null)?.closest('a, button')) return;
    dismissNow();
  };

  const cardStyle = {
    '--toast-index': index, '--toast-drag-x': `${dragX}px`, '--toast-drag-y': `${dragY}px`,
  } as React.CSSProperties;

  return (
    <div
      id={toastId}
      ref={cardRef}
      {...(supportsManualPopover ? ({ popover: 'manual' } as Record<string, string>) : {})}
      data-dragging={isDragging ? 'true' : undefined}
      style={cardStyle}
      onClick={handleBodyClick}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => { setPaused(false); reset(); }}
      onFocus={() => setPaused(true)}
      onBlur={(e) => { if (!cardRef.current?.contains(e.relatedTarget as Node | null)) setPaused(false); }}
      {...swipeHandlers}
      className="oomfy-presence-toast pointer-events-auto w-full max-w-md md:w-72 bg-dark-bg border-2 border-brand-500 shadow-pixel px-3 py-2 flex items-center justify-between gap-2.5 font-mono text-xs cursor-pointer select-none touch-none"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div className="relative flex-shrink-0">
          <PixelAvatar src={item.user.icon_url} username={item.user.username} sizeClass="w-8 h-8" />
          <span aria-hidden="true" className="w-2.5 h-2.5 bg-brand-400 border border-dark-bg absolute -bottom-0.5 -right-0.5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-white truncate">@{item.user.username} se conectó</p>
          {inRouter ? (
            <Link to={`/${item.user.username}`} onClick={(e) => { e.stopPropagation(); dismissNow(); }} className="text-[11px] text-brand-400 hover:underline inline-block mt-0.5">Ver perfil</Link>
          ) : (
            <span className="text-[11px] text-dark-muted">{item.user.name}</span>
          )}
        </div>
      </div>
      <button
        ref={closeBtnRef}
        type="button"
        {...(supportsManualPopover ? ({ popovertarget: toastId, popovertargetaction: 'hide' } as Record<string, string>) : {})}
        onClick={handleCloseClick}
        aria-label={`Cerrar aviso de conexión de @${item.user.username}`}
        className="min-w-[44px] min-h-[44px] md:min-w-[32px] md:min-h-[32px] -mr-1.5 flex items-center justify-center text-dark-muted hover:text-white active:bg-dark-card/80 transition-colors cursor-pointer touch-manipulation flex-shrink-0"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
};
