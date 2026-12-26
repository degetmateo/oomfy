import { QueryClient } from '@tanstack/react-query';
import { ClientSyncPayload, Notification, NotificationTab, PublicUser } from '@oomfy/shared';
import { ApiClient } from '../services/api.js';
import { OsNotificationSyncService } from '../services/OsNotificationSyncService.js';
import { notificationIdentityMap } from '../models/NotificationIdentityMap.js';
import { userIdentityMap } from '../models/UserIdentityMap.js';
import { publicationIdentityMap } from '../models/PublicationIdentityMap.js';
import { useAuthStore } from '../stores/authStore.js';
import {
  derivePagination, markNotificationsQuerySeen, NotificationPageResponse, syncNotificationsQueryFirstPage,
} from './notificationSyncHelpers.js';
import {
  getNotificationsQueryKey,
  markFilteredNotificationQueriesSeen,
  prependNotificationsToFilteredQueries,
} from './notificationFilteredSyncHelpers.js';

export type { NotificationPageResponse };

export class NotificationController {
  private static inFlightFirstPage: Promise<NotificationPageResponse> | null = null;
  private static inFlightNextPage = new Map<string, Promise<NotificationPageResponse>>();
  private static inFlightFiltered = new Map<string, Promise<NotificationPageResponse>>();
  private static inFlightMarkRead: Promise<void> | null = null;
  private static unreadEpoch = 0;

  public static resetForTests(): void {
    this.inFlightFirstPage = null;
    this.inFlightNextPage.clear();
    this.inFlightFiltered.clear();
    this.inFlightMarkRead = null;
    this.unreadEpoch = 0;
  }

  public static getNextPageParam(lastPage?: NotificationPageResponse): string | undefined {
    const { hasMore, nextCursor } = derivePagination(lastPage);
    return hasMore && nextCursor ? nextCursor : undefined;
  }

  public static async fetchPage(pageParam?: string, queryClient?: QueryClient | null): Promise<NotificationPageResponse> {
    const isFirstPage = !pageParam;
    if (isFirstPage && this.inFlightFirstPage) return this.inFlightFirstPage;
    if (pageParam && this.inFlightNextPage.has(pageParam)) return this.inFlightNextPage.get(pageParam)!;

    const req = (async () => {
      const startedAt = Date.now(), epoch = this.unreadEpoch;
      const query = pageParam ? `?older_id=${encodeURIComponent(pageParam)}&limit=20` : '?limit=20';
      const res = await ApiClient.get<NotificationPageResponse>(`/notifications${query}`);
      const list = res?.data?.notifications || [];
      const { hasMore, nextCursor } = derivePagination(res);
      const pending = isFirstPage && epoch === this.unreadEpoch ? res?.data?.pendingCount : undefined;
      notificationIdentityMap.ingestPage(list, pending, !isFirstPage, startedAt, {
        hasMore, nextCursor, isAuthoritative: true, reconcileDeletions: isFirstPage,
      });
      if (isFirstPage && queryClient) {
        queryClient.setQueryData(['notifications-unread-count'], { success: true, count: notificationIdentityMap.getPendingCount() });
      }
      return res;
    })();

    if (isFirstPage) {
      this.inFlightFirstPage = req;
      try { return await req; } finally { this.inFlightFirstPage = null; }
    }
    this.inFlightNextPage.set(pageParam!, req);
    try { return await req; } finally { this.inFlightNextPage.delete(pageParam!); }
  }

  public static async fetchFilteredPage(
    tab: Exclude<NotificationTab, 'all'>,
    pageParam?: string
  ): Promise<NotificationPageResponse> {
    const key = `${tab}:${pageParam || '__first__'}`;
    const existing = this.inFlightFiltered.get(key);
    if (existing) return existing;

    const req = (async () => {
      const startedAt = Date.now();
      const older = pageParam ? `&older_id=${encodeURIComponent(pageParam)}` : '';
      const res = await ApiClient.get<NotificationPageResponse>(`/notifications?filter=${tab}${older}&limit=20`);
      const list = res?.data?.notifications || [];
      const users = list
        .flatMap((n) => [n.sender, ...(n.actors || [])])
        .filter((s) => Boolean(s?.username)) as unknown as PublicUser[];
      if (users.length > 0) userIdentityMap.ingest(users, startedAt, false);
      const pubs = list.map((n) => n.target_publication).filter(Boolean);
      if (pubs.length > 0) publicationIdentityMap.ingest(pubs, startedAt);
      return res;
    })();

    this.inFlightFiltered.set(key, req);
    try { return await req; } finally { this.inFlightFiltered.delete(key); }
  }

  public static prefetchTab(tab: NotificationTab, queryClient: QueryClient): void {
    queryClient.prefetchInfiniteQuery({
      queryKey: getNotificationsQueryKey(tab),
      queryFn: ({ pageParam }) =>
        tab === 'all'
          ? this.fetchPage(pageParam ? String(pageParam) : undefined, queryClient)
          : this.fetchFilteredPage(tab, pageParam ? String(pageParam) : undefined),
      initialPageParam: '' as string,
      getNextPageParam: this.getNextPageParam,
      staleTime: 60_000,
    }).catch(() => {});
  }

  public static async refreshFirstPage(queryClient: QueryClient): Promise<NotificationPageResponse> {
    const res = await this.fetchPage(undefined, queryClient);
    syncNotificationsQueryFirstPage(queryClient, notificationIdentityMap.getPendingCount());
    return res;
  }

  public static async fetchPendingCount(queryClient?: QueryClient | null): Promise<{ success: boolean; count: number }> {
    const startedAt = Date.now(), epoch = this.unreadEpoch;
    const res = await ApiClient.get<{ success: boolean; count: number }>('/notifications/unread-count');
    if (typeof res?.count === 'number' && epoch === this.unreadEpoch) {
      notificationIdentityMap.setPendingCount(res.count, startedAt);
      if (queryClient) queryClient.setQueryData(['notifications-unread-count'], { success: true, count: notificationIdentityMap.getPendingCount() });
    }
    return res;
  }

  public static receiveRealtimeNotification(notif: Notification, queryClient: QueryClient): void {
    if (!notif?.id) return;
    this.unreadEpoch += 1;
    const cachedUnread = (queryClient.getQueryData(['notifications-unread-count']) as { count?: number } | undefined)?.count;
    if (notificationIdentityMap.getAuthoritativePendingCount() === null && typeof cachedUnread === 'number' && cachedUnread > 0) {
      notificationIdentityMap.setPendingCount(cachedUnread);
    }
    notificationIdentityMap.prependRealtime(notif);
    const nextCount = notificationIdentityMap.getPendingCount();
    queryClient.setQueryData(['notifications-unread-count'], { success: true, count: nextCount });
    syncNotificationsQueryFirstPage(queryClient, nextCount);
    const user = useAuthStore.getState().user;
    prependNotificationsToFilteredQueries(
      queryClient,
      [notif],
      user ? { id: user.id, username: user.username } : undefined
    );
  }

  public static reconcileClientSync(data: ClientSyncPayload, queryClient: QueryClient): void {
    const missed = Array.isArray(data.missed_notifications) ? data.missed_notifications : [];
    const unread = typeof data.unread_notifications_count === 'number' ? data.unread_notifications_count : undefined;
    if (missed.length > 0) {
      notificationIdentityMap.ingestPage(missed, unread, false, Date.now(), { isAuthoritative: true, reconcileDeletions: false });
      notificationIdentityMap.protectRealtimeIds(missed.map((m) => m.id));
      syncNotificationsQueryFirstPage(queryClient, notificationIdentityMap.getPendingCount());
      const user = useAuthStore.getState().user;
      prependNotificationsToFilteredQueries(
        queryClient,
        missed,
        user ? { id: user.id, username: user.username } : undefined
      );
    } else if (unread !== undefined) {
      notificationIdentityMap.setPendingCount(unread);
    }
    if (unread !== undefined) {
      queryClient.setQueryData(['notifications-unread-count'], { success: true, count: notificationIdentityMap.getPendingCount() });
    }
  }

  public static applyRemoteReadSync(queryClient: QueryClient): void {
    this.unreadEpoch += 1;
    notificationIdentityMap.markAllSeen();
    queryClient.setQueryData(['notifications-unread-count'], { success: true, count: 0 });
    markNotificationsQuerySeen(queryClient);
    markFilteredNotificationQueriesSeen(queryClient);
    void OsNotificationSyncService.clearNotifications('notifications');
  }

  public static async markAllAsRead(queryClient: QueryClient): Promise<void> {
    this.applyRemoteReadSync(queryClient);
    if (this.inFlightMarkRead) return this.inFlightMarkRead;
    const req = ApiClient.post('/notifications/read').then(() => {});
    this.inFlightMarkRead = req;
    try { await req; } finally { this.inFlightMarkRead = null; }
  }

  public static async syncOnViewEnter(
    queryClient: QueryClient,
    options: { isAuthenticated: boolean; isViewActive: boolean; force?: boolean }
  ): Promise<void> {
    if (!options.isAuthenticated || !options.isViewActive) return;
    const cachedUnread = (queryClient.getQueryData(['notifications-unread-count']) as { count?: number } | undefined)?.count ?? 0;
    if (
      options.force ||
      !notificationIdentityMap.hasFetchedList() ||
      notificationIdentityMap.isListStale(15_000) ||
      notificationIdentityMap.getPendingCount() > 0 ||
      cachedUnread > 0
    ) {
      await this.refreshFirstPage(queryClient).catch(() => {});
    }
  }
}
