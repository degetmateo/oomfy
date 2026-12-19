import React, { useRef } from 'react';
import { CheckCheck } from 'lucide-react';
import { NotificationItem } from '../../components/notifications/NotificationItem.js';
import { NotificationListScrollAnchor } from '../../components/notifications/NotificationListScrollAnchor.js';
import { useNotificationsList } from '../../hooks/useNotificationsList.js';

type NotificationsListState = ReturnType<typeof useNotificationsList>;

export const NotificationsMarkReadButton: React.FC<{
  disabled: boolean;
  onClick: () => void;
}> = ({ disabled, onClick }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="flex items-center gap-1.5 text-xs text-brand-400 hover:text-brand-300 font-semibold disabled:opacity-50"
  >
    <CheckCheck className="w-4 h-4" aria-hidden="true" />
    <span>Leídas</span>
  </button>
);

interface NotificationsContentProps {
  list: NotificationsListState;
  isViewActive: boolean;
  loadMoreRef: React.RefObject<HTMLDivElement>;
}

export const NotificationsContent: React.FC<NotificationsContentProps> = ({
  list,
  isViewActive,
  loadMoreRef,
}) => {
  const listRef = useRef<HTMLDivElement>(null);
  const {
    notifications,
    isLoading,
    isError,
    isFetchingNextPage,
    hasNextPage,
    sessionUnreadIds,
    loadMore,
    refresh,
  } = list;

  const firstId = notifications[0]?.id ?? null;
  const idsSignature = notifications.map((n) => n.id).join('|');

  if (isError && notifications.length === 0) {
    return (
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
    );
  }

  if (isLoading && notifications.length === 0) {
    return <div className="p-8 text-center text-xs text-dark-muted">Cargando notificaciones...</div>;
  }

  if (notifications.length === 0) {
    return (
      <div className="p-8 text-center text-xs text-dark-muted">
        <p className="font-semibold text-white">No tienes notificaciones pendientes.</p>
      </div>
    );
  }

  return (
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
  );
};
