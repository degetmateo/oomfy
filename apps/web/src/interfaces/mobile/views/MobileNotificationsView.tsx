import React from 'react';
import { Navigate } from 'react-router-dom';
import { NOTIFICATION_TABS } from '@oomfy/shared';
import { PullToRefresh } from '../../../components/common/PullToRefresh.js';
import { NotificationTabs } from '../../../components/notifications/NotificationTabs.js';
import { useAuthStore } from '../../../stores/authStore.js';
import { useNotificationsViewModel } from '../../../hooks/useNotificationsViewModel.js';
import { useTabSwipe } from '../../../hooks/useTabSwipe.js';
import { NotificationsContent } from '../../shared/NotificationsContent.js';
import { MobileHeader } from '../layout/MobileHeader.js';

export const MobileNotificationsView: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const vm = useNotificationsViewModel();
  const { touchHandlers } = useTabSwipe({
    tabs: NOTIFICATION_TABS,
    activeTab: vm.activeTab,
    onTabChange: vm.handleTabChange,
  });

  if (!isAuthenticated) return vm.isViewActive ? <Navigate to="/signin" replace /> : null;

  return (
    <PullToRefresh onRefresh={vm.list.refresh}>
      <div {...touchHandlers} className="flex flex-col min-h-screen font-mono touch-pan-y">
        <MobileHeader title="Notificaciones" />
        <NotificationTabs
          activeTab={vm.activeTab}
          baseId={vm.baseId}
          onTabChange={vm.handleTabChange}
          onPrefetchTab={vm.handlePrefetchTab}
        />
        <NotificationsContent
          activeTab={vm.activeTab}
          baseId={vm.baseId}
          list={vm.list}
          isViewActive={vm.isViewActive}
          loadMoreRef={vm.loadMoreRef}
        />
      </div>
    </PullToRefresh>
  );
};
