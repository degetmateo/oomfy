import { matchesNotificationTab, Notification, NotificationTab } from '@oomfy/shared';
import { MongoNotificationRepository } from '../../infrastructure/repositories/mongo/MongoNotificationRepository.js';

const MAX_PAGINATION_BATCHES = 5;

export interface FetchFilteredNotificationsParams {
  userId: string;
  viewerUsername?: string | null;
  filter: Exclude<NotificationTab, 'all'>;
  pageSize: number;
  olderId?: string | null;
  shadowExcluded: Set<string>;
  populateTargetPublications: (items: Notification[], userId: string) => Promise<Notification[]>;
}

export async function fetchFilteredNotificationsPage(
  params: FetchFilteredNotificationsParams
): Promise<{
  notifications: Notification[];
  hasMore: boolean;
  nextCursor: string | null;
}> {
  const { userId, viewerUsername, filter, pageSize, olderId, shadowExcluded, populateTargetPublications } = params;
  const types: Notification['type'][] = filter === 'quotes' ? ['quote'] : ['mention', 'comment', 'quote'];
  const matched: Notification[] = [];
  let cursor: string | null = olderId || null;
  let hasMore = false;

  for (let batchIdx = 0; batchIdx < MAX_PAGINATION_BATCHES; batchIdx++) {
    const batch = await MongoNotificationRepository.listByRecipient(userId, pageSize + 1, cursor, {
      types,
      requireTargetPublication: true,
    });
    const batchHasMore = batch.length > pageSize;
    const slice = batchHasMore ? batch.slice(0, pageSize) : batch;
    if (slice.length === 0) {
      hasMore = false;
      break;
    }

    const visible = shadowExcluded.size > 0
      ? slice.filter((n) => !shadowExcluded.has(String(n.sender?.id || '').toLowerCase()))
      : slice;

    await populateTargetPublications(visible, userId);

    for (const notif of visible) {
      if (matchesNotificationTab(notif, filter, { id: userId, username: viewerUsername })) {
        matched.push(notif);
      }
    }

    if (matched.length > pageSize) {
      const trimmed = matched.slice(0, pageSize);
      return {
        notifications: trimmed,
        hasMore: true,
        nextCursor: trimmed[trimmed.length - 1].id,
      };
    }

    cursor = slice[slice.length - 1]?.id || null;
    hasMore = batchHasMore;

    if (matched.length === pageSize || !batchHasMore || !cursor) {
      break;
    }
  }

  return {
    notifications: matched,
    hasMore,
    nextCursor: hasMore ? cursor : null,
  };
}
