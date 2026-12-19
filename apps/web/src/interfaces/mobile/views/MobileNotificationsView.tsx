import React from 'react';
import { Navigate } from 'react-router-dom';
import { PullToRefresh } from '../../../components/common/PullToRefresh.js';
import { useAuthStore } from '../../../stores/authStore.js';
import { useInfiniteScroll } from '../../../hooks/useInfiniteScroll.js';
import { useNotificationsList } from '../../../hooks/useNotificationsList.js';
import { useViewActive } from '../../../contexts/ViewActivityContext.js';
import {
  NotificationsContent,
  NotificationsMarkReadButton,
} from '../../shared/NotificationsContent.js';
import { MobileHeader } from '../layout/MobileHeader.js';

export const MobileNotificationsView: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isViewActive = useViewActive();
  const list = useNotificationsList();
  const loadMoreRef = useInfiniteScroll(list.loadMore, list.hasNextPage && !list.isFetchingNextPage);

  if (!isAuthenticated) return isViewActive ? <Navigate to="/signin" replace /> : null;

  return (
    <PullToRefresh onRefresh={list.refresh}>
      <div className="flex flex-col min-h-screen font-mono">
        <MobileHeader title="Notificaciones" onRefresh={list.refresh} hideRefreshOnMobile>
          <NotificationsMarkReadButton disabled={list.isMarkingAllRead} onClick={list.markAllRead} />
        </MobileHeader>
        <NotificationsContent list={list} isViewActive={isViewActive} loadMoreRef={loadMoreRef} />
      </div>
    </PullToRefresh>
  );
};
