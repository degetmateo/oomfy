import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { ReplyMention } from '@oomfy/shared';

interface Props {
  mentions: ReplyMention[];
  parentAuthorId?: string | null;
  parentAuthorUsername?: string | null;
  excludedUsernames: string[];
  onToggleExclude: (username: string) => void;
  onExcludeAllRemovable: () => void;
  onRestoreAll: () => void;
}

const supportsNativePopover = () =>
  typeof HTMLElement !== 'undefined' && typeof (HTMLElement.prototype as { showPopover?: unknown }).showPopover === 'function';

function renderSummary(active: ReplyMention[]): React.ReactNode {
  if (active.length === 0) return <span>esta publicación</span>;
  const tag = (u: string) => <span className="text-brand-400 font-bold">@{u}</span>;
  if (active.length === 1) return tag(active[0].username);
  if (active.length === 2) return <>{tag(active[0].username)} y {tag(active[1].username)}</>;
  const tail = active.length === 3 ? tag(active[2].username) : <span className="text-brand-400 font-bold">{active.length - 2} más</span>;
  return <>{tag(active[0].username)}, {tag(active[1].username)} y {tail}</>;
}

export const ReplyMentionsSelector: React.FC<Props> = ({
  mentions, parentAuthorId, parentAuthorUsername, excludedUsernames, onToggleExclude, onExcludeAllRemovable, onRestoreAll,
}) => {
  const safeId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const popoverId = `reply-select-${safeId}`;
  const anchorName = `--reply-select-${safeId}`;
  const supportsPopover = supportsNativePopover();
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const excludedSet = new Set(excludedUsernames.map((u) => u.toLowerCase()));
  const pId = parentAuthorId?.toLowerCase() || '';
  const pUname = parentAuthorUsername?.toLowerCase() || '';
  const isLocked = (m: ReplyMention) =>
    Boolean((pId && m.id && m.id.toLowerCase() === pId) || (pUname && m.username.toLowerCase() === pUname));
  const active = mentions.filter((m) => isLocked(m) || !excludedSet.has(m.username.toLowerCase()));
  const removable = mentions.filter((m) => !isLocked(m));
  const removableActiveCount = active.filter((m) => !isLocked(m)).length;

  useLayoutEffect(() => {
    triggerRef.current?.style.setProperty('anchor-name', anchorName);
    panelRef.current?.style.setProperty('position-anchor', anchorName);
  }, [anchorName, isOpen]);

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
      const t = e.target as Node | null;
      if (!panelRef.current?.contains(t) && !triggerRef.current?.contains(t)) setIsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); setIsOpen(false); triggerRef.current?.focus(); }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey, true); };
  }, [isOpen, supportsPopover]);

  const closePanel = () => {
    const el = panelRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    if (supportsPopover && el?.isConnected) { try { if (el.matches(':popover-open')) el.hidePopover?.(); } catch { /* ignore */ } }
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div className="mb-2 relative font-mono">
      <button
        ref={triggerRef} type="button" popovertarget={supportsPopover ? popoverId : undefined}
        popovertargetaction={supportsPopover ? 'toggle' : undefined} aria-expanded={isOpen} aria-controls={popoverId}
        onClick={() => { if (!supportsPopover) setIsOpen((v) => !v); }}
        className="text-left text-[0.8125rem] leading-[1.4] text-dark-muted hover:text-dark-text inline-flex items-center gap-1 flex-wrap cursor-pointer"
      >
        <span>Respondiendo a {renderSummary(active)}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-brand-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {(supportsPopover || isOpen) && (
        <div
          id={popoverId} ref={panelRef} popover={supportsPopover ? 'auto' : undefined}
          data-open={!supportsPopover && isOpen ? 'true' : undefined}
          className="reply-mentions-popover w-64 bg-dark-bg border border-dark-border shadow-pixel p-2 text-xs font-mono"
        >
          <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-dark-border/60">
            <span className="text-[11px] text-dark-muted font-bold">Respondiendo a</span>
            {removable.length >= 2 && (
              <button type="button" onClick={removableActiveCount > 0 ? onExcludeAllRemovable : onRestoreAll} className="text-[11px] text-brand-400 hover:underline cursor-pointer">
                {removableActiveCount > 0 ? 'Quitar otras' : 'Todas'}
              </button>
            )}
          </div>
          <div className="flex flex-col max-h-56 overflow-y-auto gap-0.5">
            {mentions.map((m) => {
              const locked = isLocked(m);
              const checked = locked || !excludedSet.has(m.username.toLowerCase());
              return (
                <label key={m.id || m.username} className={`flex items-center gap-2 px-1.5 py-1.5 ${locked ? 'opacity-75 cursor-not-allowed' : 'hover:bg-dark-card cursor-pointer'}`}>
                  <input type="checkbox" checked={checked} disabled={locked} onChange={() => !locked && onToggleExclude(m.username)} className="accent-brand-500" />
                  <span className={`truncate ${checked ? 'text-brand-400 font-bold' : 'text-dark-muted line-through'}`}>@{m.username}</span>
                  {locked && <span className="ml-auto text-[10px] text-dark-muted">autor</span>}
                </label>
              );
            })}
          </div>
          <div className="pt-1.5 mt-1.5 border-t border-dark-border/60 flex justify-end">
            <button type="button" onClick={closePanel} className="px-2.5 py-1 bg-brand-500 text-black font-bold text-[11px] pixel-button cursor-pointer">Listo</button>
          </div>
        </div>
      )}
    </div>
  );
};
