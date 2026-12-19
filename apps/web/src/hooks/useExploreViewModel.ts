import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigationType } from 'react-router-dom';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { useCursorFeed } from './useCursorFeed.js';
import { useViewActive } from '../contexts/ViewActivityContext.js';
import { useViewSearchParams } from './useViewSearchParams.js';

export const EXPLORE_TABS = ['posts', 'users'] as const;
export type ExploreTab = (typeof EXPLORE_TABS)[number];

export interface ExploreFiltersState {
  author: string;
  since: string;
  until: string;
  hasMedia: boolean;
}

const DEFAULT_FILTERS: ExploreFiltersState = { author: '', since: '', until: '', hasMedia: false };

export function useExploreViewModel() {
  const isViewActive = useViewActive();
  const navigationType = useNavigationType();
  const [searchParams, setSearchParams] = useViewSearchParams();
  const initialQ = searchParams.get('q') || '';
  const prevInitialQRef = useRef(initialQ);
  const [searchTerm, setSearchTerm] = useState(initialQ);
  const [activeTab, setActiveTab] = useState<ExploreTab>('posts');
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState<ExploreFiltersState>(DEFAULT_FILTERS);

  useEffect(() => {
    if (!isViewActive) return;
    if (initialQ !== prevInitialQRef.current) {
      prevInitialQRef.current = initialQ;
      if (initialQ !== '' || navigationType === 'POP') {
        setSearchTerm(initialQ);
      }
    }
  }, [initialQ, isViewActive, navigationType]);

  const queryClient = useQueryClient();
  const isFetchingUsers = useIsFetching({ queryKey: ['explore-users', searchTerm] }) > 0;
  const feed = useCursorFeed({
    queryKey: ['explore-posts', searchTerm, filters],
    buildUrl: (olderId) => {
      const p = new URLSearchParams({ limit: '20' });
      if (searchTerm) p.append('query', searchTerm);
      if (filters.author) p.append('author_username', filters.author);
      if (filters.since) p.append('since', filters.since);
      if (filters.until) p.append('until', filters.until);
      if (filters.hasMedia) p.append('has_media', 'true');
      if (olderId) p.append('older_id', olderId);
      return `/publications?${p.toString()}`;
    },
    enabled: activeTab === 'posts',
  });

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchTerm(value);
      setSearchParams(value ? { q: value } : {});
    },
    [setSearchParams]
  );

  const resetFilters = useCallback(() => setFilters(DEFAULT_FILTERS), []);

  const handleRefresh = useCallback(async () => {
    if (activeTab === 'posts') await feed.refetch();
    else await queryClient.refetchQueries({ queryKey: ['explore-users', searchTerm] });
  }, [activeTab, feed, queryClient, searchTerm]);

  const isRefreshing = activeTab === 'posts' ? feed.isRefetching : isFetchingUsers;

  return {
    searchTerm,
    handleSearchChange,
    activeTab,
    setActiveTab,
    showFilters,
    setShowFilters,
    filters,
    setFilters,
    resetFilters,
    allPosts: feed.posts,
    loadingPosts: feed.isLoading,
    isFetchingNextPage: feed.isFetchingNextPage,
    loadMoreRef: feed.loadMoreRef,
    handleRefresh,
    isRefreshing,
  };
}
