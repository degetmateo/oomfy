import React, { useRef } from 'react';
import { Navigate } from 'react-router-dom';
import { CheckCheck } from 'lucide-react';
import { Header } from '../components/layout/Header.js';
import { PullToRefresh } from '../components/common/PullToRefresh.js';
import { NotificationItem } from '../components/notifications/NotificationItem.js';
import { NotificationListScrollAnchor } from '../components/notifications/NotificationListScrollAnchor.js';
import { useAuthStore } from '../stores/authStore.js';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll.js';
import { useNotificationsList } from '../hooks/useNotificationsList.js';
import { useViewActive } from '../contexts/ViewActivityContext.js';

export const NotificationsView: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isViewActive = useViewActive();
  const listRef = useRef<HTMLDivElement>(null);
  const {
    notifications, isLoading, isError, isFetchingNextPage, hasNextPage,
    sessionUnreadIds, loadMore, refresh, markAllRead, isMarkingAllRead,
  } = useNotificationsList();

  const loadMoreRef = useInfiniteScroll(loadMore, hasNextPage && !isFetchingNextPage);

  if (!isAuthenticated) return isViewActive ? <Navigate to="/signin" replace /> : null;

  const firstId = notifications[0]?.id ?? null;
  const idsSignature = notifications.map((n) => n.id).join('|');

  return (
    <PullToRefresh onRefresh={refresh}>
      <div className="flex flex-col min-h-screen font-mono">
        <Header title="Notificaciones" onRefresh={refresh}>
          <button
            type="button"
            disabled={isMarkingAllRead}
            onClick={markAllRead}
            className="flex items-center gap-1.5 text-xs text-brand-400 hover:text-brand-300 font-semibold disabled:opacity-50"
          >
            <CheckCheck className="w-4 h-4" aria-hidden="true" />
            <span>Leídas</span>
          </button>
        </Header>

        {isError && notifications.length === 0 ? (
          <div className="p-8 text-center text-xs text-red-400">
            <p>No se pudieron cargar las notificaciones.</p>
            <button
              type="button"
              onClick={() => void refresh()}
              className="mt-3 px-3 py-1 border border-brand-500 text-brand-400 hover:bg-brand-500 hover:text-black font-bold pixel-button"
            >
              Reintentar
            </button>
          </div>
        ) : isLoading && notifications.length === 0 ? (
          <div className="p-8 text-center text-xs text-dark-muted">Cargando notificaciones...</div>
        ) : notifications.length > 0 ? (
          <>
            <NotificationListScrollAnchor
              firstId={firstId}
              idsCount={notifications.length}
              idsSignature={idsSignature}
              isActive={isViewActive}
              listRef={listRef}
            >
              <div ref={listRef} className="notifications-list-container divide-y divide-dark-border">
                {notifications.map((notif) => (
                  <NotificationItem
                    key={notif.id}
                    notif={notif}
                    isUnread={notif.status === 'pending' || sessionUnreadIds.has(notif.id)}
                  />
                ))}
              </div>
            </NotificationListScrollAnchor>
            <div ref={loadMoreRef} className="py-4 text-center text-xs text-dark-muted">
              {isFetchingNextPage ? (
                <span>Cargando más notificaciones...</span>
              ) : hasNextPage ? (
                <button
                  type="button"
                  onClick={loadMore}
                  className="px-3 py-1.5 border border-dark-border hover:border-brand-500 text-dark-text hover:text-brand-400 pixel-button transition-colors"
                >
                  Cargar más notificaciones
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <div className="p-8 text-center text-xs text-dark-muted">
            <p className="font-semibold text-white">No tienes notificaciones pendientes.</p>
          </div>
        )}
      </div>
    </PullToRefresh>
  );
};
