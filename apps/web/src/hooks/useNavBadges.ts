import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '../stores/authStore.js';
import { ChatController } from '../controllers/ChatController.js';
import { NotificationController } from '../controllers/NotificationController.js';
import { OsNotificationSyncService } from '../services/OsNotificationSyncService.js';
import { useChatUnreadCountModel } from './useChatModel.js';
import { useNotificationAuthoritativeCount } from './useNotificationModel.js';

export function useNavBadges() {
  const { user, isAuthenticated } = useAuthStore();
  const authoritativePending = useNotificationAuthoritativeCount();
  const modelUnreadMessages = useChatUnreadCountModel();
  const enabled = Boolean(isAuthenticated && user);

  const { data: notifData } = useQuery<{ success: boolean; count: number }>({
    queryKey: ['notifications-unread-count'],
    queryFn: () => NotificationController.fetchPendingCount(),
    enabled,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const { data: chatData } = useQuery<{ success: boolean; count: number }>({
    queryKey: ['unread-messages-count'],
    queryFn: () => ChatController.fetchUnreadCount(),
    enabled,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const pendingNotifs = authoritativePending ?? notifData?.count ?? 0;
  const unreadMessages = modelUnreadMessages ?? chatData?.count ?? 0;

  useEffect(() => {
    OsNotificationSyncService.syncAppBadge(enabled ? pendingNotifs + unreadMessages : 0);
  }, [enabled, pendingNotifs, unreadMessages]);

  return { pendingNotifs, unreadMessages };
}
