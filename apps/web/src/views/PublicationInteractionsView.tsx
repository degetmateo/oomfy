import React, { useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { Header } from '../components/layout/Header.js';
import { PullToRefresh } from '../components/common/PullToRefresh.js';
import { CachedTabPanel } from '../components/common/CachedTabPanel.js';
import { ApiClient } from '../services/api.js';
import { PublicationCacheService } from '../services/PublicationCacheService.js';
import { publicationIdentityMap } from '../models/PublicationIdentityMap.js';
import { usePublicationModel } from '../hooks/usePublicationModel.js';
import { useTabSwipe } from '../hooks/useTabSwipe.js';
import { useRevalidateOnViewResume } from '../contexts/ViewActivityContext.js';
import { useViewSearchParams } from '../hooks/useViewSearchParams.js';
import {
  PublicationInteractionsTabs,
  INTERACTION_TABS,
  InteractionTab,
} from '../components/publication/PublicationInteractionsTabs.js';
import { PublicationInteractionsQuotesTab } from '../components/publication/PublicationInteractionsQuotesTab.js';
import { PublicationInteractionsUsersTab } from '../components/publication/PublicationInteractionsUsersTab.js';

export const PublicationInteractionsView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useViewSearchParams();
  const queryClient = useQueryClient();
  const rawTab = searchParams.get('tab') as InteractionTab;
  const activeTab: InteractionTab = INTERACTION_TABS.includes(rawTab) ? rawTab : 'quotes';
  const pub = usePublicationModel(id);

  const { data, refetch } = useQuery({
    queryKey: ['publication', id],
    queryFn: async () => {
      const fetchedAt = Date.now();
      const d = (await ApiClient.get<any>(`/publications/${id}`)).data;
      if (d?.publication) publicationIdentityMap.ingest([d.publication], fetchedAt);
      return d;
    },
    placeholderData: () => PublicationCacheService.getPlaceholderDetailData(queryClient, id),
    enabled: Boolean(id),
    staleTime: 60 * 1000,
    refetchOnMount: 'always',
  });

  useRevalidateOnViewResume(() => refetch(), 60_000);

  const author = pub?.author?.username || data?.publication?.author?.username;
  const subtitle = author ? `Publicación de @${author}` : undefined;

  const handleTabChange = (tab: InteractionTab) => setSearchParams({ tab }, { replace: true });
  const { touchHandlers } = useTabSwipe({ tabs: INTERACTION_TABS, activeTab, onTabChange: handleTabChange });

  const activeTabQueryKey =
    activeTab === 'quotes'
      ? ['publication-quotes', id]
      : ['publication-interactions-users', id, activeTab];
  const isFetchingPublication = useIsFetching({ queryKey: ['publication', id] }) > 0;
  const isFetchingTab = useIsFetching({ queryKey: activeTabQueryKey }) > 0;
  const handleRefresh = useCallback(
    () =>
      Promise.all([
        refetch(),
        queryClient.refetchQueries({ queryKey: activeTabQueryKey }),
      ]),
    [refetch, queryClient, activeTab, id]
  );

  if (!id) return null;

  return (
    <PullToRefresh onRefresh={handleRefresh}>
      <div {...touchHandlers} className="flex flex-col min-h-screen font-mono">
        <Header
          title="Interacciones"
          subtitle={subtitle}
          showBack
          onRefresh={handleRefresh}
          isRefreshing={isFetchingPublication || isFetchingTab}
        />
        <PublicationInteractionsTabs activeTab={activeTab} onChangeTab={handleTabChange} />
        <div className="flex-1 relative">
          <CachedTabPanel active={activeTab === 'quotes'}><PublicationInteractionsQuotesTab publicationId={id} /></CachedTabPanel>
          <CachedTabPanel active={activeTab === 'shares'}><PublicationInteractionsUsersTab publicationId={id} type="shares" /></CachedTabPanel>
          <CachedTabPanel active={activeTab === 'likes'}><PublicationInteractionsUsersTab publicationId={id} type="likes" /></CachedTabPanel>
        </div>
      </div>
    </PullToRefresh>
  );
};
