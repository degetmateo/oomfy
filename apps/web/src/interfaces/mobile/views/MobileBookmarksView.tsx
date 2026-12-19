import React from 'react';
import { Navigate } from 'react-router-dom';
import { PullToRefresh } from '../../../components/common/PullToRefresh.js';
import { useBookmarksViewModel } from '../../../hooks/useBookmarksViewModel.js';
import { useViewActive } from '../../../contexts/ViewActivityContext.js';
import { BookmarksContent } from '../../shared/BookmarksContent.js';
import { MobileHeader } from '../layout/MobileHeader.js';

export const MobileBookmarksView: React.FC = () => {
  const isViewActive = useViewActive();
  const vm = useBookmarksViewModel();

  if (!vm.isAuthenticated) return isViewActive ? <Navigate to="/signin" replace /> : null;

  return (
    <PullToRefresh onRefresh={vm.handleRefresh}>
      <div className="flex flex-col min-h-screen font-mono">
        <MobileHeader
          title="Guardados"
          subtitle={`${vm.items.length} ${vm.items.length === 1 ? 'publicación' : 'publicaciones'}`}
          onRefresh={vm.handleRefresh}
          isRefreshing={vm.isRefreshing}
          hideRefreshOnMobile
        />
        <BookmarksContent vm={vm} />
      </div>
    </PullToRefresh>
  );
};
