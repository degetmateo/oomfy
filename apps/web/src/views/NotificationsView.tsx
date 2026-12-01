import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCheck } from 'lucide-react';
import { Notification } from '@oomfy/shared';
import { Header } from '../components/layout/Header.js';
import { PullToRefresh } from '../components/common/PullToRefresh.js';
import { NotificationItem } from '../components/notifications/NotificationItem.js';
import { NotificationListScrollAnchor } from '../components/notifications/NotificationListScrollAnchor.js';
import { useAuthStore } from '../stores/authStore.js';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll.js';
import { NotificationController } from '../controllers/NotificationController.js';
import { useNotificationModel } from '../hooks/useNotificationModel.js';
import { useViewActive, useRevalidateOnViewResume } from '../contexts/ViewActivityContext.js';
import { SocketClient } from '../services/socket.js';

export const NotificationsView: React.FC = () => {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isViewActive = useViewActive();
  const { notifications: modelNotifications, pendingCount } = useNotificationModel();
  const [sessionUnreadIds, setSessionUnreadIds] = useState<Set<string>>(new Set());
  const isMarkingReadRef = useRef(false);
  const wasActiveRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);

  const { data, isLoading, isError, refetch, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInfiniteQuery<{ success: boolean; data: { notifications: Notification[]; pendingCount: number } }>({
      queryKey: ['notifications-infinite-list'],
      queryFn: ({ pageParam }) => NotificationController.fetchPage(pageParam ? String(pageParam) : undefined),
      initialPageParam: '' as string,
      getNextPageParam: NotificationController.getNextPageParam,
      placeholderData: () => NotificationController.getPlaceholderData(),
      retry: 2,
      retryOnMount: true,
      staleTime: 60 * 1000,
      gcTime: 30 * 60 * 1000,
      enabled: isAuthenticated,
    });

  useRevalidateOnViewResume(() => refetch(), 60_000);

  useEffect(() => {
    SocketClient.setViewingNotifications(Boolean(isAuthenticated && isViewActive));
    return () => {
      SocketClient.setViewingNotifications(false);
    };
  }, [isAuthenticated, isViewActive]);

  useEffect(() => {
    const wasActive = wasActiveRef.current;
    wasActiveRef.current = isViewActive;

    if (!isViewActive) {
      setSessionUnreadIds((prev) => (prev.size > 0 ? new Set() : prev));
      return;
    }

    if (!wasActive && isAuthenticated) {
      const cachedUnread =
        (queryClient.getQueryData(['notifications-unread-count']) as { count?: number } | undefined)?.count ?? 0;
      if (pendingCount > 0 || cachedUnread > 0) {
        void refetch();
      }
    }
  }, [isViewActive, isAuthenticated, pendingCount, queryClient, refetch]);

  const allNotifications = useMemo(() => {
    const pages = data?.pages;
    if (!pages?.length) return modelNotifications;
    const modelMap = new Map(modelNotifications.map((n) => [n.id, n]));
    const seenIds = new Set<string>();
    const merged: Notification[] = [];
    for (const page of pages) {
      const items = page?.data?.notifications;
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (!item?.id || seenIds.has(item.id)) continue;
        seenIds.add(item.id);
        merged.push(modelMap.get(item.id) || item);
      }
    }
    return merged;
  }, [data?.pages, modelNotifications]);

  const recoveredErrorRef = useRef(false);

  useEffect(() => {
    if (!recoveredErrorRef.current && isAuthenticated && isError) {
      recoveredErrorRef.current = true;
      refetch();
    }
  }, [isAuthenticated, isError, refetch]);

  useEffect(() => {
    if (!isViewActive || !isAuthenticated) return;

    const newlyPending = allNotifications.filter((n) => n.status === 'pending').map((n) => n.id);
    if (newlyPending.length > 0) {
      setSessionUnreadIds((prev) => {
        let changed = false;
        for (const id of newlyPending) {
          if (!prev.has(id)) {
            changed = true;
            break;
          }
        }
        if (!changed) return prev;
        const next = new Set(prev);
        for (const id of newlyPending) next.add(id);
        return next;
      });
    }

    const cachedUnreadCount =
      (queryClient.getQueryData(['notifications-unread-count']) as { count?: number } | undefined)?.count ?? 0;
    const pagePendingCount = data?.pages?.[0]?.data?.pendingCount ?? 0;
    const hasUnreadToMark =
      newlyPending.length > 0 || pendingCount > 0 || pagePendingCount > 0 || cachedUnreadCount > 0;

    if (hasUnreadToMark && !isMarkingReadRef.current) {
      isMarkingReadRef.current = true;
      NotificationController.markAllAsRead(queryClient)
        .catch(() => {})
        .finally(() => {
          isMarkingReadRef.current = false;
        });
    }
  }, [isViewActive, isAuthenticated, allNotifications, pendingCount, data, queryClient]);

  const markAllMutation = useMutation({
    mutationFn: () => NotificationController.markAllAsRead(queryClient),
    onSuccess: () => {
      setSessionUnreadIds(new Set());
      queryClient.invalidateQueries({ queryKey: ['notifications-infinite-list'] });
    },
  });

  const loadMoreRef = useInfiniteScroll(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, Boolean(hasNextPage && !isFetchingNextPage));

  if (!isAuthenticated) return isViewActive ? <Navigate to="/signin" replace /> : null;

  const firstId = allNotifications[0]?.id ?? null;
  const idsSignature = allNotifications.map((n) => n.id).join('|');

  return (
    <PullToRefresh onRefresh={() => refetch()}>
      <div className="flex flex-col min-h-screen font-mono">
        <Header title="Notificaciones" onRefresh={() => refetch()}>
          <button onClick={() => markAllMutation.mutate()} className="flex items-center gap-1.5 text-xs text-brand-400 hover:text-brand-300 font-semibold">
            <CheckCheck className="w-4 h-4" /><span>Leídas</span>
          </button>
        </Header>
        {isError && allNotifications.length === 0 ? (
          <div className="p-8 text-center text-xs text-red-400">
            <p>No se pudieron cargar las notificaciones.</p>
            <button onClick={() => refetch()} className="mt-3 px-3 py-1 border border-brand-500 text-brand-400 hover:bg-brand-500 hover:text-black font-bold pixel-button">Reintentar</button>
          </div>
        ) : isLoading && allNotifications.length === 0 ? <div className="p-8 text-center text-xs text-dark-muted">Cargando notificaciones...</div> : allNotifications.length > 0 ? (
          <>
            <NotificationListScrollAnchor
              firstId={firstId}
              idsCount={allNotifications.length}
              idsSignature={idsSignature}
              isActive={isViewActive}
              listRef={listRef}
            >
              <div ref={listRef} className="notifications-list-container divide-y divide-dark-border">
                {allNotifications.map((notif) => (
                  <NotificationItem key={notif.id} notif={notif} isUnread={notif.status === 'pending' || sessionUnreadIds.has(notif.id)} />
                ))}
              </div>
            </NotificationListScrollAnchor>
            <div ref={loadMoreRef} className="py-4 text-center text-xs text-dark-muted">
              {isFetchingNextPage ? (
                <span>Cargando más notificaciones...</span>
              ) : hasNextPage ? (
                <button
                  type="button"
                  onClick={() => void fetchNextPage()}
                  className="px-3 py-1.5 border border-dark-border hover:border-brand-500 text-dark-text hover:text-brand-400 pixel-button transition-colors"
                >
                  Cargar más notificaciones
                </button>
              ) : null}
            </div>
          </>
        ) : <div className="p-8 text-center text-xs text-dark-muted"><p className="font-semibold text-white">No tienes notificaciones pendientes.</p></div>}
      </div>
    </PullToRefresh>
  );
};
