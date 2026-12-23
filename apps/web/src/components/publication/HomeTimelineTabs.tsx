import React from 'react';
import { Publication } from '@oomfy/shared';
import { safeLocalGet, safeLocalRemove } from '../../utils/safeStorage.js';
import { PublicationCard } from './PublicationCard.js';

export type HomeTimelineTab = 'foryou' | 'global' | 'following';
export const HOME_TIMELINE_TABS: readonly HomeTimelineTab[] = ['foryou', 'global', 'following'];
export const HOME_TIMELINE_LEGACY_STORAGE_KEY = 'oomfy_home_timeline_tab';
export const HOME_TIMELINE_STORAGE_KEY = 'oomfy_home_timeline_tab_v2';

const LABELS: Record<HomeTimelineTab, string> = {
  foryou: 'Para ti',
  global: 'Global',
  following: 'Siguiendo',
};

export function readSavedTimelineTab(raw: string | null): HomeTimelineTab {
  return raw === 'global' || raw === 'following' || raw === 'foryou' ? raw : 'foryou';
}

export function loadSavedTimelineTab(): HomeTimelineTab {
  safeLocalRemove(HOME_TIMELINE_LEGACY_STORAGE_KEY);
  return readSavedTimelineTab(safeLocalGet(HOME_TIMELINE_STORAGE_KEY));
}

export const HomeTimelineTabs: React.FC<{
  activeTab: HomeTimelineTab;
  onTabChange: (t: HomeTimelineTab) => void;
  onActiveTabReselect?: (t: HomeTimelineTab) => void;
  isRefreshing?: boolean;
}> = ({ activeTab, onTabChange, onActiveTabReselect, isRefreshing = false }) => (
  <div role="tablist" aria-label="Timelines de inicio" className="flex border-b border-dark-border bg-dark-bg/80 select-none">
    {onActiveTabReselect && (
      <span role="status" aria-live="polite" className="sr-only">
        {isRefreshing ? 'Actualizando timeline...' : ''}
      </span>
    )}
    {HOME_TIMELINE_TABS.map((tab) => {
      const selected = activeTab === tab;
      const canReselect = selected && Boolean(onActiveTabReselect);
      const showRefreshing = selected && isRefreshing;
      return (
        <button
          key={tab}
          type="button"
          role="tab"
          aria-selected={selected}
          aria-busy={showRefreshing || undefined}
          title={canReselect ? 'Volver arriba y actualizar' : undefined}
          onClick={() => {
            if (selected) {
              onActiveTabReselect?.(tab);
            } else {
              onTabChange(tab);
            }
          }}
          className={`flex-1 py-3 text-xs sm:text-sm font-bold tracking-wider transition-colors border-b-2 ${
            selected ? 'text-brand-400 border-brand-400' : 'text-dark-muted hover:text-white border-transparent'
          }`}
        >
          <span className={showRefreshing ? 'motion-safe:animate-pulse' : undefined}>{LABELS[tab]}</span>
        </button>
      );
    })}
  </div>
);

export const TimelineFeedList: React.FC<{
  posts: Publication[];
  isLoading: boolean;
  isFetchingNextPage: boolean;
  hasNextPage?: boolean;
  loadMoreRef: React.RefObject<HTMLDivElement>;
  listContainerRef?: React.RefObject<HTMLDivElement>;
  emptyTitle: string;
  emptySubtitle: string;
}> = ({ posts, isLoading, isFetchingNextPage, hasNextPage, loadMoreRef, listContainerRef, emptyTitle, emptySubtitle }) => {
  if (isLoading) return <div className="p-8 text-center text-xs text-dark-muted">Cargando publicaciones...</div>;
  if (posts.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-dark-muted">
        <p className="font-bold text-white">{emptyTitle}</p>
        <p className="mt-1">{emptySubtitle}</p>
      </div>
    );
  }
  return (
    <>
      <div ref={listContainerRef} tabIndex={-1} className="divide-y divide-dark-border outline-none">
        {(() => {
          const seen = new Map<string, number>();
          return posts.map((post, idx) => {
            const count = seen.get(post.id) || 0;
            seen.set(post.id, count + 1);
            const rowKey = count === 0 ? post.id : `${post.id}-dup-${count}`;
            return (
              <div key={rowKey} data-feed-post-id={post.id}>
                <PublicationCard post={post} index={idx} />
              </div>
            );
          });
        })()}
      </div>
      <div ref={loadMoreRef} className="py-4 text-center text-xs text-dark-muted">
        {isFetchingNextPage && <span>Cargando más publicaciones...</span>}
        {hasNextPage && <a href="/?page=2" className="sr-only">Siguiente página</a>}
      </div>
    </>
  );
};
