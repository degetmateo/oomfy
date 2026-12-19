import React from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { PublicationCard } from '../../components/publication/PublicationCard.js';
import { CachedTabPanel } from '../../components/common/CachedTabPanel.js';
import { ExploreFilterPanel } from '../../components/explore/ExploreFilterPanel.js';
import { ExploreUsersTab } from '../../components/explore/ExploreUsersTab.js';
import { useExploreViewModel } from '../../hooks/useExploreViewModel.js';

type ExploreViewModel = ReturnType<typeof useExploreViewModel>;

interface ExploreResultsSectionProps {
  vm: ExploreViewModel;
}

export const ExploreResultsSection: React.FC<ExploreResultsSectionProps> = ({ vm }) => {
  const {
    searchTerm,
    handleSearchChange,
    activeTab,
    setActiveTab,
    showFilters,
    setShowFilters,
    filters,
    setFilters,
    resetFilters,
    allPosts,
    loadingPosts,
    isFetchingNextPage,
    loadMoreRef,
  } = vm;

  return (
    <>
      <div className="p-3 sm:p-4 border-b border-dark-border bg-dark-bg">
        <form role="search" onSubmit={(e) => e.preventDefault()} className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            <label htmlFor="explore-search" className="sr-only">Buscar palabras, temas, frases</label>
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-dark-muted" aria-hidden="true" />
            <input
              id="explore-search"
              name="q"
              type="search"
              enterKeyHint="search"
              spellCheck={false}
              value={searchTerm}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Buscar palabras, temas, frases..."
              className="w-full pl-9 pr-8 py-2 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => handleSearchChange('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-2.5 text-dark-muted hover:text-white"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
          {activeTab === 'posts' && (
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              aria-expanded={showFilters}
              aria-label="Filtros de búsqueda"
              className={`p-2 border transition-colors ${
                showFilters
                  ? 'bg-brand-500 text-black border-brand-500'
                  : 'border-dark-border bg-dark-card text-dark-muted hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </form>
        <div className="flex border-b border-dark-border mt-3 text-xs">
          {(['posts', 'users'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              aria-pressed={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 py-2 font-bold transition-colors border-b-2 ${
                activeTab === tab
                  ? 'border-brand-500 text-brand-400'
                  : 'border-transparent text-dark-muted hover:text-white'
              }`}
            >
              {tab === 'posts' ? 'Publicaciones' : 'Usuarios'}
            </button>
          ))}
        </div>
      </div>

      {showFilters && activeTab === 'posts' && (
        <ExploreFilterPanel values={filters} onChange={setFilters} onReset={resetFilters} />
      )}

      <div className="relative">
        <CachedTabPanel active={activeTab === 'posts'}>
          {loadingPosts ? (
            <div className="p-8 text-center text-xs text-dark-muted">Buscando publicaciones...</div>
          ) : allPosts.length > 0 ? (
            <>
              {allPosts.map((post, idx) => (
                <PublicationCard key={post.id} post={post} index={idx} />
              ))}
              <div ref={loadMoreRef} className="py-4 text-center text-xs text-dark-muted">
                {isFetchingNextPage && <span>Cargando más publicaciones...</span>}
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-xs text-dark-muted">No se encontraron publicaciones.</div>
          )}
        </CachedTabPanel>
        <CachedTabPanel active={activeTab === 'users'}>
          <ExploreUsersTab searchTerm={searchTerm} />
        </CachedTabPanel>
      </div>
    </>
  );
};
