import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigationType } from 'react-router-dom';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { Header } from '../components/layout/Header.js';
import { MobileOnlineFollowingButton } from '../components/layout/MobileOnlineFollowingButton.js';
import { PullToRefresh } from '../components/common/PullToRefresh.js';
import { PublicationCard } from '../components/publication/PublicationCard.js';
import { CachedTabPanel } from '../components/common/CachedTabPanel.js';
import { ExploreFilterPanel } from '../components/explore/ExploreFilterPanel.js';
import { ExploreUsersTab } from '../components/explore/ExploreUsersTab.js';
import { useCursorFeed } from '../hooks/useCursorFeed.js';
import { useTabSwipe } from '../hooks/useTabSwipe.js';
import { useViewActive } from '../contexts/ViewActivityContext.js';
import { useViewSearchParams } from '../hooks/useViewSearchParams.js';

const EXPLORE_TABS = ['posts', 'users'] as const;

export const ExploreView: React.FC = () => {
  const isViewActive = useViewActive();
  const navigationType = useNavigationType();
  const [searchParams, setSearchParams] = useViewSearchParams();
  const initialQ = searchParams.get('q') || '';
  const prevInitialQRef = useRef(initialQ);
  const [searchTerm, setSearchTerm] = useState(initialQ);
  const [activeTab, setActiveTab] = useState<'posts' | 'users'>('posts');
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState({ author: '', since: '', until: '', hasMedia: false });
  const { touchHandlers } = useTabSwipe({ tabs: EXPLORE_TABS, activeTab, onTabChange: setActiveTab });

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
  const {
    posts: allPosts,
    isLoading: loadingPosts,
    isFetchingNextPage,
    isRefetching: isRefetchingPosts,
    refetch: refetchPosts,
    loadMoreRef,
  } = useCursorFeed({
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

  const handleRefresh = useCallback(async () => {
    if (activeTab === 'posts') {
      await refetchPosts();
    } else {
      await queryClient.refetchQueries({ queryKey: ['explore-users', searchTerm] });
    }
  }, [activeTab, refetchPosts, queryClient, searchTerm]);

  return (
    <PullToRefresh onRefresh={handleRefresh}>
      <div {...touchHandlers} className="flex flex-col min-h-screen font-mono">
        <Header
          title="Explorar"
          onRefresh={handleRefresh}
          isRefreshing={activeTab === 'posts' ? isRefetchingPosts : isFetchingUsers}
          hideRefreshOnMobile
        >
          <MobileOnlineFollowingButton />
        </Header>
      <div className="p-3 sm:p-4 border-b border-dark-border bg-dark-bg">
        <form role="search" onSubmit={(e) => e.preventDefault()} className="flex gap-2">
          <div className="relative flex-1">
            <label htmlFor="explore-search" className="sr-only">Buscar palabras, temas, frases</label>
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-dark-muted" aria-hidden="true" />
            <input
              id="explore-search" name="q" type="search" enterKeyHint="search" spellCheck={false}
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setSearchParams(e.target.value ? { q: e.target.value } : {}); }}
              placeholder="Buscar palabras, temas, frases..."
              className="w-full pl-9 pr-8 py-2 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500"
            />
            {searchTerm && (
              <button type="button" onClick={() => { setSearchTerm(''); setSearchParams({}); }} aria-label="Limpiar búsqueda" className="absolute right-2.5 top-2.5 text-dark-muted hover:text-white">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
          {activeTab === 'posts' && (
            <button type="button" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters} aria-label="Filtros de búsqueda" className={`p-2 border transition-colors ${showFilters ? 'bg-brand-500 text-black border-brand-500' : 'border-dark-border bg-dark-card text-dark-muted hover:text-white'}`}>
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </form>
        <div className="flex border-b border-dark-border mt-3 text-xs">
          {(['posts', 'users'] as const).map((tab) => (
            <button key={tab} type="button" aria-pressed={activeTab === tab} onClick={() => setActiveTab(tab)} className={`flex-1 py-2 font-bold transition-colors border-b-2 ${activeTab === tab ? 'border-brand-500 text-brand-400' : 'border-transparent text-dark-muted hover:text-white'}`}>
              {tab === 'posts' ? 'Publicaciones' : 'Usuarios'}
            </button>
          ))}
        </div>
      </div>

      {showFilters && activeTab === 'posts' && (
        <ExploreFilterPanel values={filters} onChange={setFilters} onReset={() => setFilters({ author: '', since: '', until: '', hasMedia: false })} />
      )}
      <div className="relative">
        <CachedTabPanel active={activeTab === 'posts'}>
          {loadingPosts ? <div className="p-8 text-center text-xs text-dark-muted">Buscando publicaciones...</div> : allPosts.length > 0 ? (
            <>
              {allPosts.map((post, idx) => <PublicationCard key={post.id} post={post} index={idx} />)}
              <div ref={loadMoreRef} className="py-4 text-center text-xs text-dark-muted">{isFetchingNextPage && <span>Cargando más publicaciones...</span>}</div>
            </>
          ) : <div className="p-8 text-center text-xs text-dark-muted">No se encontraron publicaciones.</div>}
        </CachedTabPanel>
        <CachedTabPanel active={activeTab === 'users'}>
          <ExploreUsersTab searchTerm={searchTerm} />
        </CachedTabPanel>
      </div>
      </div>
    </PullToRefresh>
  );
};
