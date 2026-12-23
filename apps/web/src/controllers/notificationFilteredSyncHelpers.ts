import { QueryClient } from '@tanstack/react-query';
import { matchesNotificationTab, Notification, NotificationTab, NotificationViewerContext } from '@oomfy/shared';
import { compareNotificationsDesc } from '../models/notificationModelHelpers.js';

export const NOTIFICATION_FILTERED_TABS: readonly Exclude<NotificationTab, 'all'>[] = ['quotes', 'mentions'];

export function getNotificationsQueryKey(tab: NotificationTab): readonly string[] {
  return tab === 'all' ? ['notifications-infinite-list'] : ['notifications-infinite-list', tab];
}

export function prependNotificationsToFilteredQueries(
  queryClient: QueryClient,
  incoming: Notification[],
  viewer?: NotificationViewerContext | null
): void {
  if (incoming.length === 0) return;

  for (const tab of NOTIFICATION_FILTERED_TABS) {
    const queryKey = getNotificationsQueryKey(tab);
    const matches = incoming.filter((n) => matchesNotificationTab(n, tab, viewer));
    if (matches.length === 0) continue;

    queryClient.setQueryData(queryKey, (old: any) => {
      if (!old?.pages?.length) return old;

      const matchIds = new Set(matches.map((m) => m.id));
      const matchById = new Map(matches.map((m) => [m.id, m]));
      const restPages = old.pages.slice(1).map((page: any) => ({
        ...page,
        data: page?.data
          ? {
              ...page.data,
              notifications: Array.isArray(page.data.notifications)
                ? page.data.notifications.filter((n: Notification) => !matchIds.has(n?.id))
                : page.data.notifications,
            }
          : page?.data,
      }));

      const firstPage = old.pages[0];
      const existingFirst: Notification[] = Array.isArray(firstPage?.data?.notifications)
        ? firstPage.data.notifications
        : [];
      const mergedMap = new Map<string, Notification>();
      for (const n of existingFirst) {
        if (n?.id) mergedMap.set(n.id, n);
      }
      for (const m of matches) {
        const prev = mergedMap.get(m.id);
        mergedMap.set(m.id, prev ? { ...prev, ...matchById.get(m.id)! } : m);
      }

      const sortedFirst = Array.from(mergedMap.values()).sort((a, b) =>
        compareNotificationsDesc(a, b, new Map())
      );

      const currentPending = typeof firstPage?.data?.pendingCount === 'number' ? firstPage.data.pendingCount : 0;
      const addedPending = matches.filter((m) => m.status === 'pending' && !existingFirst.some((e) => e.id === m.id && e.status === 'pending')).length;

      return {
        ...old,
        pages: [
          {
            ...firstPage,
            data: {
              ...firstPage?.data,
              notifications: sortedFirst,
              pendingCount: currentPending + addedPending,
            },
          },
          ...restPages,
        ],
      };
    });
  }
}

export function markFilteredNotificationQueriesSeen(queryClient: QueryClient): void {
  for (const tab of NOTIFICATION_FILTERED_TABS) {
    queryClient.setQueryData(getNotificationsQueryKey(tab), (old: any) => {
      if (!old?.pages?.length) return old;
      return {
        ...old,
        pages: old.pages.map((page: any) => ({
          ...page,
          data: page?.data
            ? {
                ...page.data,
                pendingCount: 0,
                notifications: Array.isArray(page.data.notifications)
                  ? page.data.notifications.map((n: Notification) =>
                      n.status === 'seen' ? n : { ...n, status: 'seen' }
                    )
                  : page.data.notifications,
              }
            : page?.data,
        })),
      };
    });
  }
}

export function flattenFilteredNotificationPages(
  pages: Array<{ data?: { notifications?: Notification[] } }> | undefined,
  liveById: Map<string, Notification>
): Notification[] {
  if (!pages?.length) return [];
  const seen = new Set<string>();
  const result: Notification[] = [];

  for (const page of pages) {
    const items = page?.data?.notifications;
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      const live = liveById.get(item.id);
      if (live) {
        result.push({
          ...item,
          status: live.status === 'seen' ? 'seen' : item.status,
          ...(item.target_publication === undefined && live.target_publication !== undefined
            ? { target_publication: live.target_publication }
            : {}),
        });
      } else {
        result.push(item);
      }
    }
  }

  return result;
}
