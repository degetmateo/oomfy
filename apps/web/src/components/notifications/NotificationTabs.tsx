import React, { useEffect, useRef } from 'react';
import { NOTIFICATION_TABS, NotificationTab } from '@oomfy/shared';

const LABELS: Record<NotificationTab, string> = {
  all: 'Todas',
  quotes: 'Citas',
  mentions: 'Menciones',
};

interface NotificationTabsProps {
  activeTab: NotificationTab;
  onTabChange: (tab: NotificationTab) => void;
  onActiveTabReselect?: (tab: NotificationTab) => void;
  onPrefetchTab?: (tab: NotificationTab) => void;
  isRefreshing?: boolean;
  baseId: string;
}

export const NotificationTabs: React.FC<NotificationTabsProps> = ({
  activeTab,
  onTabChange,
  onActiveTabReselect,
  onPrefetchTab,
  isRefreshing = false,
  baseId,
}) => {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    const idx = NOTIFICATION_TABS.indexOf(activeTab);
    const el = idx >= 0 ? tabRefs.current[idx] : null;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [activeTab]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const moveFocus = (nextIdx: number) => {
      e.preventDefault();
      tabRefs.current[nextIdx]?.focus();
    };
    if (e.key === 'ArrowRight') moveFocus((idx + 1) % NOTIFICATION_TABS.length);
    else if (e.key === 'ArrowLeft') moveFocus((idx - 1 + NOTIFICATION_TABS.length) % NOTIFICATION_TABS.length);
    else if (e.key === 'Home') moveFocus(0);
    else if (e.key === 'End') moveFocus(NOTIFICATION_TABS.length - 1);
  };

  return (
    <div
      role="tablist"
      aria-label="Filtrar notificaciones"
      {...({ focusgroup: 'tablist nomemory' } as Record<string, string>)}
      className="flex border-b border-dark-border bg-dark-bg/80 select-none overflow-x-auto font-mono"
    >
      {onActiveTabReselect && (
        <span role="status" aria-live="polite" className="sr-only">
          {isRefreshing ? 'Actualizando notificaciones...' : ''}
        </span>
      )}
      {NOTIFICATION_TABS.map((tab, idx) => {
        const selected = activeTab === tab;
        const canReselect = selected && Boolean(onActiveTabReselect);
        const showRefreshing = selected && isRefreshing;
        return (
          <button
            key={tab}
            ref={(el) => { tabRefs.current[idx] = el; }}
            id={`${baseId}-tab-${tab}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-busy={showRefreshing || undefined}
            tabIndex={selected ? 0 : -1}
            {...(selected ? { focusgroupstart: '' } : {})}
            title={canReselect ? 'Volver arriba y actualizar' : undefined}
            onClick={() => {
              if (selected) onActiveTabReselect?.(tab);
              else onTabChange(tab);
            }}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            onMouseEnter={() => { if (!selected) onPrefetchTab?.(tab); }}
            onTouchStart={() => { if (!selected) onPrefetchTab?.(tab); }}
            className="oomfy-notif-tab flex-1 min-h-[44px] py-3 px-2 text-xs sm:text-sm font-bold tracking-wider whitespace-nowrap transition-colors text-dark-muted hover:text-white focus-visible:outline-offset-[-2px]"
          >
            <span className={showRefreshing ? 'motion-safe:animate-pulse' : undefined}>{LABELS[tab]}</span>
          </button>
        );
      })}
    </div>
  );
};
