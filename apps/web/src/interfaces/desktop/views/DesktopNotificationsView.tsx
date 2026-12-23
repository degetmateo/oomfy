import React from 'react';
import { Navigate } from 'react-router-dom';
import { NotificationTabs } from '../../../components/notifications/NotificationTabs.js';
import { useAuthStore } from '../../../stores/authStore.js';
import { useNotificationsViewModel } from '../../../hooks/useNotificationsViewModel.js';
import { NotificationsContent } from '../../shared/NotificationsContent.js';
import { DesktopHeader } from '../layout/DesktopHeader.js';

export const DesktopNotificationsView: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const vm = useNotificationsViewModel();

  if (!isAuthenticated) return vm.isViewActive ? <Navigate to="/signin" replace /> : null;

  return (
    <div className="flex flex-col min-h-screen font-mono">
      <DesktopHeader title="Notificaciones" />
      <NotificationTabs
        activeTab={vm.activeTab}
        baseId={vm.baseId}
        onTabChange={vm.handleTabChange}
        onActiveTabReselect={vm.handleActiveTabReselect}
        onPrefetchTab={vm.handlePrefetchTab}
        isRefreshing={vm.list.isRefetching}
      />
      <NotificationsContent
        activeTab={vm.activeTab}
        baseId={vm.baseId}
        list={vm.list}
        isViewActive={vm.isViewActive}
        loadMoreRef={vm.loadMoreRef}
      />
    </div>
  );
};
