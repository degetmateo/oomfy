import React, { useRef } from 'react';
import { AtSign, Quote } from 'lucide-react';
import { NOTIFICATION_TABS, NotificationTab } from '@oomfy/shared';
import { NotificationItem } from '../../components/notifications/NotificationItem.js';
import { NotificationListScrollAnchor } from '../../components/notifications/NotificationListScrollAnchor.js';
import { useNotificationsList } from '../../hooks/useNotificationsList.js';

type NotificationsListState = ReturnType<typeof useNotificationsList>;

interface NotificationsContentProps {
  activeTab?: NotificationTab;
  baseId: string;
  list: NotificationsListState;
  isViewActive: boolean;
  loadMoreRef: React.RefObject<HTMLDivElement>;
}

const NotificationListSkeleton: React.FC = () => (
  <div role="status" aria-busy="true" aria-label="Cargando notificaciones" className="divide-y divide-dark-border">
    {Array.from({ length: 4 }).map((_, i) => (
      <div key={i} className="p-4 flex gap-3.5 items-start motion-safe:animate-pulse">
        <div className="w-5 h-5 bg-dark-card border border-dark-border flex-shrink-0" />
        <div className="w-9 h-9 bg-dark-card border border-dark-border flex-shrink-0" />
        <div className="flex-1 space-y-2 min-w-0">
          <div className="h-3.5 w-2/3 bg-dark-card border border-dark-border" />
          <div className="h-3 w-1/2 bg-dark-card border border-dark-border" />
        </div>
      </div>
    ))}
  </div>
);

const NotificationEmptyState: React.FC<{ tab: NotificationTab }> = ({ tab }) => {
  if (tab === 'quotes') {
    return (
      <div role="status" className="p-8 text-center text-xs text-dark-muted flex flex-col items-center gap-2">
        <Quote className="w-7 h-7 text-dark-muted/70" aria-hidden="true" />
        <p className="font-semibold text-white">Aún no tienes citas.</p>
        <p>Cuando alguien cite una de tus publicaciones, aparecerá aquí.</p>
      </div>
    );
  }
  if (tab === 'mentions') {
    return (
      <div role="status" className="p-8 text-center text-xs text-dark-muted flex flex-col items-center gap-2">
        <AtSign className="w-7 h-7 text-dark-muted/70" aria-hidden="true" />
        <p className="font-semibold text-white">Aún no tienes menciones.</p>
        <p>Cuando alguien te mencione en una publicación o respuesta, aparecerá aquí.</p>
      </div>
    );
  }
  return (
    <div role="status" className="p-8 text-center text-xs text-dark-muted">
      <p className="font-semibold text-white">No tienes notificaciones pendientes.</p>
    </div>
  );
};

export const NotificationsContent: React.FC<NotificationsContentProps> = ({
  activeTab = 'all',
  baseId,
  list,
  isViewActive,
  loadMoreRef,
}) => {
  const listRef = useRef<HTMLDivElement>(null);
  const { notifications, isLoading, isError, isFetchingNextPage, hasNextPage, sessionUnreadIds, loadMore, refresh } = list;
  const firstId = notifications[0]?.id ?? null;
  const idsSignature = notifications.map((n) => n.id).join('|');
  const isEmptyFocusable = notifications.length === 0 && !isError && !isLoading;

  return (
    <>
      {NOTIFICATION_TABS.map((tab) => {
        const isSelected = activeTab === tab;
        return (
          <div
            key={tab}
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-${tab}`}
            hidden={!isSelected}
            tabIndex={isSelected && isEmptyFocusable ? 0 : undefined}
          >
            {isSelected && (
              <div>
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
                  <NotificationListSkeleton />
                ) : notifications.length === 0 ? (
                  <NotificationEmptyState tab={tab} />
                ) : (
                  <>
                    <NotificationListScrollAnchor
                      key={tab}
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
                )}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
};
