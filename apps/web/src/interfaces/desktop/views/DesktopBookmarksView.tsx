import React from 'react';
import { Navigate } from 'react-router-dom';
import { useBookmarksViewModel } from '../../../hooks/useBookmarksViewModel.js';
import { useViewActive } from '../../../contexts/ViewActivityContext.js';
import { BookmarksContent } from '../../shared/BookmarksContent.js';
import { DesktopHeader } from '../layout/DesktopHeader.js';

export const DesktopBookmarksView: React.FC = () => {
  const isViewActive = useViewActive();
  const vm = useBookmarksViewModel();

  if (!vm.isAuthenticated) return isViewActive ? <Navigate to="/signin" replace /> : null;

  return (
    <div className="flex flex-col min-h-screen font-mono">
      <DesktopHeader
        title="Guardados"
        subtitle={`${vm.items.length} ${vm.items.length === 1 ? 'publicación' : 'publicaciones'}`}
        onRefresh={vm.handleRefresh}
        isRefreshing={vm.isRefreshing}
      />
      <BookmarksContent vm={vm} />
    </div>
  );
};
