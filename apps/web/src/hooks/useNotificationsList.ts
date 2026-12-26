import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { matchesNotificationTab, NotificationTab } from '@oomfy/shared';
import { NotificationController, NotificationPageResponse } from '../controllers/NotificationController.js';
import {
  flattenFilteredNotificationPages,
  getNotificationsQueryKey,
} from '../controllers/notificationFilteredSyncHelpers.js';
import { useNotificationModel, useNotificationPagination } from './useNotificationModel.js';
import { useAuthStore } from '../stores/authStore.js';
import { useViewActive } from '../contexts/ViewActivityContext.js';
import { SocketClient } from '../services/socket.js';

export function useNotificationsList(activeTab: NotificationTab = 'all') {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const currentUser = useAuthStore((s) => s.user);
  const isViewActive = useViewActive();
  const { notifications: allNotifications, pendingCount } = useNotificationModel();
  const pagination = useNotificationPagination();
  const [sessionUnreadIds, setSessionUnreadIds] = useState<Set<string>>(new Set());
  const [isSyncingOnEnter, setIsSyncingOnEnter] = useState(false);
  const isMarkingReadRef = useRef(false);
  const wasActiveRef = useRef(false);
  const recoveredErrorRef = useRef(false);

  const allQuery = useInfiniteQuery<NotificationPageResponse>({
    queryKey: getNotificationsQueryKey('all'),
    queryFn: ({ pageParam }) => NotificationController.fetchPage(pageParam ? String(pageParam) : undefined, queryClient),
    initialPageParam: '' as string,
    getNextPageParam: NotificationController.getNextPageParam,
    retry: 2,
    retryOnMount: true,
    staleTime: 60 * 1000,
    gcTime: 30 * 60 * 1000,
    enabled: isAuthenticated,
  });

  const quotesQuery = useInfiniteQuery<NotificationPageResponse>({
    queryKey: getNotificationsQueryKey('quotes'),
    queryFn: ({ pageParam }) => NotificationController.fetchFilteredPage('quotes', pageParam ? String(pageParam) : undefined),
    initialPageParam: '' as string,
    getNextPageParam: NotificationController.getNextPageParam,
    retry: 2,
    staleTime: 60 * 1000,
    gcTime: 30 * 60 * 1000,
    enabled: isAuthenticated && activeTab === 'quotes',
  });

  const mentionsQuery = useInfiniteQuery<NotificationPageResponse>({
    queryKey: getNotificationsQueryKey('mentions'),
    queryFn: ({ pageParam }) => NotificationController.fetchFilteredPage('mentions', pageParam ? String(pageParam) : undefined),
    initialPageParam: '' as string,
    getNextPageParam: NotificationController.getNextPageParam,
    retry: 2,
    staleTime: 60 * 1000,
    gcTime: 30 * 60 * 1000,
    enabled: isAuthenticated && activeTab === 'mentions',
  });

  const activeQuery = activeTab === 'quotes' ? quotesQuery : activeTab === 'mentions' ? mentionsQuery : allQuery;

  const liveById = useMemo(
    () => new Map(allNotifications.map((n) => [n.id, n])),
    [allNotifications]
  );

  const viewer = useMemo(
    () => (currentUser ? { id: currentUser.id, username: currentUser.username } : undefined),
    [currentUser?.id, currentUser?.username]
  );

  const notifications = useMemo(() => {
    if (activeTab === 'all') return allNotifications;
    const flattened = flattenFilteredNotificationPages(activeQuery.data?.pages, liveById);
    return flattened.filter((n) => matchesNotificationTab(n, activeTab, viewer));
  }, [activeTab, allNotifications, activeQuery.data?.pages, liveById, viewer]);

  useEffect(() => {
    SocketClient.setViewingNotifications(Boolean(isAuthenticated && isViewActive));
    return () => { SocketClient.setViewingNotifications(false); };
  }, [isAuthenticated, isViewActive]);

  useEffect(() => {
    const wasActive = wasActiveRef.current;
    wasActiveRef.current = isViewActive;
    if (!isViewActive) {
      setSessionUnreadIds((prev) => (prev.size > 0 ? new Set() : prev));
      setIsSyncingOnEnter(false);
      return;
    }
    if (!wasActive && isAuthenticated) {
      recoveredErrorRef.current = false;
      setIsSyncingOnEnter(true);
      const cachedUnread = (queryClient.getQueryData(['notifications-unread-count']) as { count?: number } | undefined)?.count ?? 0;
      const tasks: Promise<unknown>[] = [
        NotificationController.syncOnViewEnter(queryClient, { isAuthenticated, isViewActive }),
      ];
      if (activeTab !== 'all' && (activeQuery.isStale || cachedUnread > 0)) {
        tasks.push(activeQuery.refetch());
      }
      void Promise.allSettled(tasks).finally(() => setIsSyncingOnEnter(false));
    }
  }, [isViewActive, isAuthenticated, queryClient, activeTab]);

  useEffect(() => {
    if (!allQuery.isError) {
      recoveredErrorRef.current = false;
      return;
    }
    if (!recoveredErrorRef.current && isAuthenticated) {
      recoveredErrorRef.current = true;
      void allQuery.refetch();
    }
  }, [isAuthenticated, allQuery.isError, allQuery.refetch]);

  useEffect(() => {
    if (!isViewActive || !isAuthenticated) return;
    if ((allQuery.isLoading || isSyncingOnEnter) && notifications.length === 0) return;
    const newlyPending = notifications.filter((n) => n.status === 'pending').map((n) => n.id);
    if (newlyPending.length > 0) {
      setSessionUnreadIds((prev) => {
        if (newlyPending.every((id) => prev.has(id))) return prev;
        const next = new Set(prev);
        for (const id of newlyPending) next.add(id);
        return next;
      });
    }
    const cachedUnread = (queryClient.getQueryData(['notifications-unread-count']) as { count?: number } | undefined)?.count ?? 0;
    const pagePending = activeQuery.data?.pages?.[0]?.data?.pendingCount ?? 0;
    if ((newlyPending.length > 0 || pendingCount > 0 || pagePending > 0 || cachedUnread > 0) && !isMarkingReadRef.current) {
      isMarkingReadRef.current = true;
      NotificationController.markAllAsRead(queryClient)
        .catch(() => {})
        .finally(() => { isMarkingReadRef.current = false; });
    }
  }, [isViewActive, isAuthenticated, isSyncingOnEnter, allQuery.isLoading, notifications, pendingCount, activeQuery.data, queryClient]);

  const refresh = useCallback(async () => {
    if (activeTab === 'all') {
      if (allQuery.isError) await allQuery.refetch();
      else await NotificationController.refreshFirstPage(queryClient);
    } else {
      await activeQuery.refetch();
    }
  }, [activeTab, activeQuery, allQuery, queryClient]);

  const hasNextPage = activeTab === 'all'
    ? Boolean(allQuery.hasNextPage ?? pagination.hasMore)
    : Boolean(activeQuery.hasNextPage);

  const loadMore = useCallback(() => {
    if (hasNextPage && !activeQuery.isFetchingNextPage) {
      void activeQuery.fetchNextPage();
    }
  }, [activeQuery, hasNextPage]);

  return {
    notifications,
    isLoading: activeQuery.isLoading,
    isError: activeQuery.isError,
    isFetchingNextPage: activeQuery.isFetchingNextPage,
    isRefetching: activeQuery.isRefetching,
    hasNextPage,
    sessionUnreadIds,
    loadMore,
    refresh,
  };
}
