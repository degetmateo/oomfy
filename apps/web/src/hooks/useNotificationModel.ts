import { useSyncExternalStore } from 'react';
import { notificationIdentityMap } from '../models/NotificationIdentityMap.js';

export function useNotificationModel() {
  const notifications = useSyncExternalStore(
    (cb) => notificationIdentityMap.subscribeList(cb),
    () => notificationIdentityMap.getNotifications()
  );
  const pendingCount = useSyncExternalStore(
    (cb) => notificationIdentityMap.subscribeCount(cb),
    () => notificationIdentityMap.getPendingCount()
  );
  return { notifications, pendingCount };
}

export function useNotificationAuthoritativeCount(): number | null {
  return useSyncExternalStore(
    (cb) => notificationIdentityMap.subscribeCount(cb),
    () => notificationIdentityMap.getAuthoritativePendingCount()
  );
}

export function useNotificationPagination() {
  return useSyncExternalStore(
    (cb) => notificationIdentityMap.subscribePagination(cb),
    () => notificationIdentityMap.getPagination()
  );
}
