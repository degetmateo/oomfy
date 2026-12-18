import { useCallback, useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { NotificationController, NotificationPageResponse } from '../controllers/NotificationController.js';
import { useNotificationModel, useNotificationPagination } from './useNotificationModel.js';
import { useAuthStore } from '../stores/authStore.js';
import { useViewActive } from '../contexts/ViewActivityContext.js';
import { SocketClient } from '../services/socket.js';

export function useNotificationsList() {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isViewActive = useViewActive();
  const { notifications, pendingCount } = useNotificationModel();
  const pagination = useNotificationPagination();
  const [sessionUnreadIds, setSessionUnreadIds] = useState<Set<string>>(new Set());
  const isMarkingReadRef = useRef(false);
  const wasActiveRef = useRef(false);
  const recoveredErrorRef = useRef(false);

  const query = useInfiniteQuery<NotificationPageResponse>({
    queryKey: ['notifications-infinite-list'],
    queryFn: ({ pageParam }) => NotificationController.fetchPage(pageParam ? String(pageParam) : undefined, queryClient),
    initialPageParam: '' as string,
    getNextPageParam: NotificationController.getNextPageParam,
    retry: 2,
    retryOnMount: true,
    staleTime: 60 * 1000,
    gcTime: 30 * 60 * 1000,
    enabled: isAuthenticated,
  });

  useEffect(() => {
    SocketClient.setViewingNotifications(Boolean(isAuthenticated && isViewActive));
    return () => { SocketClient.setViewingNotifications(false); };
  }, [isAuthenticated, isViewActive]);

  useEffect(() => {
    const wasActive = wasActiveRef.current;
    wasActiveRef.current = isViewActive;
    if (!isViewActive) {
      setSessionUnreadIds((prev) => (prev.size > 0 ? new Set() : prev));
      return;
    }
    if (!wasActive && isAuthenticated) {
      void NotificationController.syncOnViewEnter(queryClient, { isAuthenticated, isViewActive });
    }
  }, [isViewActive, isAuthenticated, queryClient]);

  useEffect(() => {
    if (!recoveredErrorRef.current && isAuthenticated && query.isError) {
      recoveredErrorRef.current = true;
      void NotificationController.refreshFirstPage(queryClient).catch(() => {});
    }
  }, [isAuthenticated, query.isError, queryClient]);

  useEffect(() => {
    if (!isViewActive || !isAuthenticated) return;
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
    const pagePending = query.data?.pages?.[0]?.data?.pendingCount ?? 0;
    if ((newlyPending.length > 0 || pendingCount > 0 || pagePending > 0 || cachedUnread > 0) && !isMarkingReadRef.current) {
      isMarkingReadRef.current = true;
      NotificationController.markAllAsRead(queryClient)
        .catch(() => {})
        .finally(() => { isMarkingReadRef.current = false; });
    }
  }, [isViewActive, isAuthenticated, notifications, pendingCount, query.data, queryClient]);

  const markAllMutation = useMutation({
    mutationFn: () => NotificationController.markAllAsRead(queryClient),
    onSuccess: () => setSessionUnreadIds(new Set()),
  });

  const refresh = useCallback(async () => {
    await NotificationController.refreshFirstPage(queryClient);
  }, [queryClient]);

  const loadMore = useCallback(() => {
    if ((query.hasNextPage || pagination.hasMore) && !query.isFetchingNextPage) {
      void query.fetchNextPage();
    }
  }, [query, pagination.hasMore]);

  return {
    notifications, isLoading: query.isLoading, isError: query.isError,
    isFetchingNextPage: query.isFetchingNextPage, hasNextPage: Boolean(query.hasNextPage ?? pagination.hasMore),
    sessionUnreadIds, loadMore, refresh, markAllRead: () => markAllMutation.mutate(),
    isMarkingAllRead: markAllMutation.isPending,
  };
}
