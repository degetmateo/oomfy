import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, MessageSquare, X } from 'lucide-react';
import { InAppNotificationToastItem } from '../../stores/inAppNotificationStore.js';
import { PixelAvatar } from './PixelAvatar.js';
import { useToastSwipeDismiss } from './useToastSwipeDismiss.js';

const supportsManualPopover = typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;

interface Props {
  item: InAppNotificationToastItem;
  index: number;
  inRouter: boolean;
  onDismiss: (id: number, wasFocused: boolean) => void;
  closeBtnRef: (el: HTMLButtonElement | null) => void;
}

const RouterBodyButton: React.FC<{ href: string; onAfter: () => void; children: React.ReactNode }> = ({
  href, onAfter, children,
}) => {
  const navigate = useNavigate();
  return (
    <div
      role="link"
      tabIndex={0}
      onClick={(e) => {
        if ((e.target as HTMLElement | null)?.closest('button')) return;
        onAfter();
        navigate(href);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onAfter();
          navigate(href);
        }
      }}
      className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
    >
      {children}
    </div>
  );
};

export const InAppNotificationToastCard: React.FC<Props> = ({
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
    try { if (!el.matches(':popover-open')) el.showPopover(); } catch {}
    return () => {
      try { if (typeof el.hidePopover === 'function' && el.matches(':popover-open')) el.hidePopover(); } catch {}
    };
  }, []);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(dismissNow, 5000);
    return () => window.clearTimeout(timer);
  }, [dismissNow, paused]);

  const handleCloseClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    onDismiss(item.id, Boolean(active && cardRef.current?.contains(active)));
  };

  const content = (
    <>
      <div className="relative flex-shrink-0">
        <PixelAvatar src={item.avatarUrl} username={item.username} sizeClass="w-8 h-8" />
        <span aria-hidden="true" className="w-3.5 h-3.5 bg-dark-bg border border-brand-500 flex items-center justify-center absolute -bottom-1 -right-1">
          {item.kind === 'chat' ? <MessageSquare className="w-2.5 h-2.5 text-brand-400" /> : <Bell className="w-2.5 h-2.5 text-brand-400" />}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-bold text-white leading-snug line-clamp-2">{item.title}</p>
        {item.body && <p className="text-[11px] text-dark-muted font-sans truncate mt-0.5">{item.body}</p>}
      </div>
    </>
  );

  const cardStyle = { '--toast-index': index, '--toast-drag-x': `${dragX}px`, '--toast-drag-y': `${dragY}px` } as React.CSSProperties;

  return (
    <div
      id={toastId}
      ref={cardRef}
      {...(supportsManualPopover ? ({ popover: 'manual' } as Record<string, string>) : {})}
      data-dragging={isDragging ? 'true' : undefined}
      style={cardStyle}
      onClick={() => { if (!inRouter && !consumeSwiped()) dismissNow(); }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => { setPaused(false); reset(); }}
      onFocus={() => setPaused(true)}
      onBlur={(e) => { if (!cardRef.current?.contains(e.relatedTarget as Node | null)) setPaused(false); }}
      {...swipeHandlers}
      className="oomfy-notif-toast pointer-events-auto w-full max-w-md md:w-80 bg-dark-bg border-2 border-brand-500 shadow-pixel px-3 py-2 flex items-center justify-between gap-2.5 font-mono text-xs select-none touch-none"
    >
      {inRouter ? (
        <RouterBodyButton href={item.href} onAfter={() => { if (!consumeSwiped()) dismissNow(); }}>
          {content}
        </RouterBodyButton>
      ) : (
        <div className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">{content}</div>
      )}
      <button
        ref={closeBtnRef}
        type="button"
        {...(supportsManualPopover ? ({ popovertarget: toastId, popovertargetaction: 'hide' } as Record<string, string>) : {})}
        onClick={handleCloseClick}
        aria-label={`Cerrar notificación de @${item.username}`}
        className="min-w-[44px] min-h-[44px] md:min-w-[32px] md:min-h-[32px] -mr-1.5 flex items-center justify-center text-dark-muted hover:text-white active:bg-dark-card/80 transition-colors cursor-pointer touch-manipulation flex-shrink-0"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
};
