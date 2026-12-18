import { QueryClient } from '@tanstack/react-query';
import { Notification } from '@oomfy/shared';
import { notificationIdentityMap } from '../models/NotificationIdentityMap.js';
import { getNotificationGroupKey } from '../models/notificationModelHelpers.js';

export interface NotificationPageResponse {
  success: boolean;
  data: {
    notifications: Notification[];
    pendingCount: number;
    hasMore?: boolean;
    nextCursor?: string | null;
  };
}

export function derivePagination(res?: NotificationPageResponse): { hasMore: boolean; nextCursor: string | null } {
  const data = res?.data;
  if (!data) return { hasMore: false, nextCursor: null };
  if (typeof data.hasMore === 'boolean') {
    return { hasMore: data.hasMore, nextCursor: data.hasMore ? (data.nextCursor ?? null) : null };
  }
  const notifs = data.notifications;
  const hasMore = Array.isArray(notifs) && notifs.length >= 20;
  return { hasMore, nextCursor: hasMore ? (notifs[notifs.length - 1]?.id ?? null) : null };
}

export function syncNotificationsQueryFirstPage(queryClient: QueryClient, pendingCount: number): boolean {
  let updated = false;
  const modelList = notificationIdentityMap.getNotifications();
  const modelById = new Map(modelList.map((n) => [n.id, n]));
  const pagination = notificationIdentityMap.getPagination();

  queryClient.setQueryData(['notifications-infinite-list'], (old: any) => {
    if (!old?.pages?.length) return old;
    updated = true;

    const restPages = old.pages.slice(1).map((page: any) => ({
      ...page,
      data: page?.data ? {
        ...page.data,
        notifications: Array.isArray(page.data.notifications)
          ? page.data.notifications
              .filter((n: Notification) => n?.id && modelById.has(n.id))
              .map((n: Notification) => modelById.get(n.id)!)
          : page.data.notifications,
      } : page?.data,
    }));

    const restIds = new Set<string>();
    const restGroupKeys = new Set<string>();
    for (const p of restPages) {
      for (const n of (p?.data?.notifications || []) as Notification[]) {
        if (n?.id) restIds.add(n.id);
        const gk = getNotificationGroupKey(n);
        if (gk) restGroupKeys.add(gk);
      }
    }

    const page0Items = modelList.filter((n) => {
      if (restIds.has(n.id)) return false;
      const gk = getNotificationGroupKey(n);
      return !(gk && restGroupKeys.has(gk));
    });

    const firstPage = old.pages[0];
    return {
      ...old,
      pages: [
        {
          ...firstPage,
          data: {
            ...firstPage?.data,
            notifications: page0Items,
            pendingCount,
            ...(restPages.length === 0 ? { hasMore: pagination.hasMore, nextCursor: pagination.nextCursor } : {}),
          },
        },
        ...restPages,
      ],
    };
  });
  return updated;
}

export function markNotificationsQuerySeen(queryClient: QueryClient): void {
  queryClient.setQueryData(['notifications-infinite-list'], (old: any) => {
    if (!old?.pages?.length) return old;
    return {
      ...old,
      pages: old.pages.map((page: any) => ({
        ...page,
        data: page?.data ? {
          ...page.data,
          pendingCount: 0,
          notifications: Array.isArray(page.data.notifications)
            ? page.data.notifications.map((n: Notification) => (n.status === 'seen' ? n : { ...n, status: 'seen' }))
            : page.data.notifications,
        } : page?.data,
      })),
    };
  });
}
