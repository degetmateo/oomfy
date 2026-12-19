import React from 'react';
import { ArrowUp } from 'lucide-react';
import { CachedTabPanel } from '../../components/common/CachedTabPanel.js';
import { ForYouTimelineSection } from '../../components/publication/ForYouTimelineSection.js';
import { TimelineFeedList } from '../../components/publication/HomeTimelineTabs.js';
import { useHomeFeedViewModel } from '../../hooks/useHomeFeedViewModel.js';

type HomeFeedViewModel = ReturnType<typeof useHomeFeedViewModel>;

interface HomeFeedPanelsProps {
  vm: HomeFeedViewModel;
}

export const HomeFeedPanels: React.FC<HomeFeedPanelsProps> = ({ vm }) => {
  const {
    activeTab,
    forYouFeed,
    globalFeed,
    followingFeed,
    forYouListRef,
    globalAutoRefresh,
    followingAutoRefresh,
    activeAutoRefresh,
    unseenCount,
  } = vm;

  return (
    <>
      {unseenCount > 0 && (
        <div className="sticky top-[4.25rem] z-30 flex justify-center pointer-events-none py-2 -mb-10">
          <button
            ref={activeAutoRefresh.pillButtonRef}
            type="button"
            onClick={activeAutoRefresh.scrollToTopAndClear}
            className="pointer-events-auto bg-dark-card/95 border-2 border-brand-500 text-brand-400 hover:bg-brand-500 hover:text-black shadow-pixel font-mono text-xs font-bold px-3.5 py-1.5 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{unseenCount === 1 ? '1 nueva publicación' : `${unseenCount} nuevas publicaciones`}</span>
          </button>
        </div>
      )}
      <div className="relative">
        <CachedTabPanel active={activeTab === 'foryou'}>
          <ForYouTimelineSection
            isAuthenticated={true}
            posts={forYouFeed.posts}
            isLoading={forYouFeed.isLoading}
            isFetchingNextPage={forYouFeed.isFetchingNextPage}
            hasNextPage={forYouFeed.hasNextPage}
            loadMoreRef={forYouFeed.loadMoreRef}
            listContainerRef={forYouListRef}
          />
        </CachedTabPanel>
        <CachedTabPanel active={activeTab === 'global'}>
          <TimelineFeedList
            posts={globalFeed.posts}
            isLoading={globalFeed.isLoading}
            isFetchingNextPage={globalFeed.isFetchingNextPage}
            hasNextPage={globalFeed.hasNextPage}
            loadMoreRef={globalFeed.loadMoreRef}
            listContainerRef={globalAutoRefresh.listContainerRef}
            emptyTitle="No hay publicaciones aún."
            emptySubtitle="¡Sé el primero en compartir algo en oomfy!"
          />
        </CachedTabPanel>
        <CachedTabPanel active={activeTab === 'following'}>
          <TimelineFeedList
            posts={followingFeed.posts}
            isLoading={followingFeed.isLoading}
            isFetchingNextPage={followingFeed.isFetchingNextPage}
            hasNextPage={followingFeed.hasNextPage}
            loadMoreRef={followingFeed.loadMoreRef}
            listContainerRef={followingAutoRefresh.listContainerRef}
            emptyTitle="Aún no hay publicaciones aquí."
            emptySubtitle="Sigue a otros miembros de oomfy para ver sus publicaciones en esta timeline."
          />
        </CachedTabPanel>
      </div>
    </>
  );
};
