import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ReplyMention } from '@oomfy/shared';

interface Props {
  mentions: ReplyMention[];
  hiddenCount: number;
}

function hasNativePopover(): boolean {
  return (
    typeof HTMLElement !== 'undefined' &&
    typeof (HTMLElement.prototype as { showPopover?: unknown }).showPopover === 'function'
  );
}

export const ReplyMentionsOverflowPopover: React.FC<Props> = ({ mentions, hiddenCount }) => {
  const safeId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const popoverId = `reply-mentions-${safeId}`;
  const anchorName = `--reply-mentions-${safeId}`;
  const supportsPopover = hasNativePopover();
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    triggerRef.current?.style.setProperty('anchor-name', anchorName);
    panelRef.current?.style.setProperty('position-anchor', anchorName);
  }, [anchorName]);

  useEffect(() => {
    const el = panelRef.current;
    if (!supportsPopover || !el) return;
    const onToggle = (e: Event) => {
      const next = (e as { newState?: string }).newState;
      setIsOpen(next ? next === 'open' : Boolean(el.matches?.(':popover-open')));
    };
    el.addEventListener('toggle', onToggle);
    return () => el.removeEventListener('toggle', onToggle);
  }, [supportsPopover]);

  useEffect(() => {
    if (supportsPopover || !isOpen) return;
    const onDown = (e: Event) => {
      const target = e.target as Node | null;
      if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) setIsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); setIsOpen(false); triggerRef.current?.focus(); }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [isOpen, supportsPopover]);

  const closePanel = () => {
    const el = panelRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    if (supportsPopover && el?.isConnected) {
      try { if (el.matches(':popover-open')) el.hidePopover?.(); } catch { /* ignore */ }
    }
    setIsOpen(false);
  };

  return (
    <span className="relative inline-flex items-center" data-no-card-nav="true" onClick={(e) => e.stopPropagation()}>
      <button
        ref={triggerRef}
        type="button"
        popovertarget={supportsPopover ? popoverId : undefined}
        popovertargetaction={supportsPopover ? 'toggle' : undefined}
        aria-expanded={isOpen}
        aria-controls={popoverId}
        onClick={(e) => { e.stopPropagation(); if (!supportsPopover) setIsOpen((v) => !v); }}
        className="text-brand-400 font-bold hover:underline cursor-pointer"
      >
        y {hiddenCount} más
      </button>
      <div
        id={popoverId}
        ref={panelRef}
        popover={supportsPopover ? 'auto' : undefined}
        data-open={!supportsPopover && isOpen ? 'true' : undefined}
        data-no-card-nav="true"
        onClick={(e) => e.stopPropagation()}
        className="reply-mentions-popover w-56 max-h-60 overflow-y-auto bg-dark-bg border border-dark-border shadow-pixel p-1.5 text-xs font-mono"
      >
        <p className="px-2 py-1 text-[11px] text-dark-muted border-b border-dark-border/60 mb-1">
          Participantes mencionados
        </p>
        <div className="flex flex-col">
          {mentions.map((m) => (
            <Link
              key={m.id || m.username}
              to={`/${m.username}`}
              onClick={(e) => { e.stopPropagation(); closePanel(); }}
              className="px-2 py-1.5 text-brand-400 font-bold hover:bg-dark-card hover:underline truncate"
            >
              @{m.username}
            </Link>
          ))}
        </div>
      </div>
    </span>
  );
};
