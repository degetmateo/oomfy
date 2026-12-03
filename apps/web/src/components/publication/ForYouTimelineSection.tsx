import React, { useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Publication } from '@oomfy/shared';
import { useUserTopics } from '../../hooks/useUserTopics.js';
import { TopicOnboardingCard } from './TopicOnboardingCard.js';
import { TimelineFeedList } from './HomeTimelineTabs.js';

interface Props {
  isAuthenticated: boolean;
  posts: Publication[];
  isLoading: boolean;
  isFetchingNextPage: boolean;
  hasNextPage?: boolean;
  loadMoreRef: React.RefObject<HTMLDivElement>;
  listContainerRef: React.RefObject<HTMLDivElement>;
}

export const ForYouTimelineSection: React.FC<Props> = ({
  isAuthenticated, posts, isLoading, isFetchingNextPage, hasNextPage, loadMoreRef, listContainerRef,
}) => {
  const [isEditingTopics, setIsEditingTopics] = useState(false);
  const topics = useUserTopics();
  const initialSelected = useMemo(
    () => topics.myTopics.slice(0, 5).map((t) => t.topic_slug),
    [topics.myTopics]
  );

  const showOnboarding = isAuthenticated && !topics.isLoading && (!topics.onboarded || isEditingTopics);

  return (
    <>
      {showOnboarding ? (
        <TopicOnboardingCard
          catalog={topics.catalog}
          initialSelected={initialSelected}
          isSaving={topics.isSaving}
          errorMessage={topics.saveError}
          isEditing={isEditingTopics}
          onSave={topics.saveInterests}
          onSkip={topics.skipOnboarding}
          onCancelEdit={() => setIsEditingTopics(false)}
        />
      ) : (
        isAuthenticated && topics.catalog.length > 0 && (
          <div className="flex items-center justify-between px-4 py-2 border-b border-dark-border bg-dark-card/20 text-[11px] font-mono">
            <span className="text-dark-muted truncate">
              {topics.myTopics.length > 0
                ? `Tus temas: ${topics.myTopics.slice(0, 3).map((t) => `#${t.topic_slug}`).join(' ')}`
                : 'Feed personalizado según tu actividad'}
            </span>
            <button
              type="button"
              onClick={() => setIsEditingTopics(true)}
              className="flex items-center gap-1 text-brand-400 hover:underline flex-shrink-0 ml-2"
            >
              <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
              <span>Temas</span>
            </button>
          </div>
        )
      )}

      <TimelineFeedList
        posts={posts}
        isLoading={isLoading}
        isFetchingNextPage={isFetchingNextPage}
        hasNextPage={hasNextPage}
        loadMoreRef={loadMoreRef}
        listContainerRef={listContainerRef}
        emptyTitle="No hay recomendaciones aún."
        emptySubtitle="Explora la timeline Global o interactúa con publicaciones para entrenar tu feed."
      />
    </>
  );
};
