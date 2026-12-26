export type NotificationClearScope = 'all' | 'notifications' | 'chat' | 'publication';

interface ClearPayload {
  type: 'CLEAR_NOTIFICATIONS';
  scope: NotificationClearScope;
  chatId?: string;
  publicationId?: string;
}

function matchesClearCriteria(notification: Notification, criteria: ClearPayload): boolean {
  if (criteria.scope === 'all') return true;
  const data = (notification?.data || {}) as Record<string, unknown>;
  const tag = String(notification?.tag || '').toLowerCase();
  const url = String(data.url || '').toLowerCase();

  if (criteria.scope === 'notifications') {
    return data.category !== 'messages' && !tag.startsWith('chat-') && !url.startsWith('/chats');
  }
  if (criteria.scope === 'chat') {
    const target = String(criteria.chatId || '').trim().toLowerCase();
    if (!target) return false;
    return (
      String(data.chatId || '').toLowerCase() === target ||
      tag === `chat-${target}` ||
      url === '/chats' ||
      url === `/chats?id=${target}`
    );
  }
  if (criteria.scope === 'publication') {
    const target = String(criteria.publicationId || '').trim().toLowerCase();
    if (!target) return false;
    return (
      String(data.publicationId || '').toLowerCase() === target ||
      url === `/publication/${target}`
    );
  }
  return false;
}

export class OsNotificationSyncService {
  public static async clearNotifications(
    scope: NotificationClearScope,
    targetId?: string | null
  ): Promise<void> {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    if ((scope === 'chat' || scope === 'publication') && !targetId?.trim()) return;

    const payload: ClearPayload = {
      type: 'CLEAR_NOTIFICATIONS',
      scope,
      ...(scope === 'chat' && targetId ? { chatId: targetId.trim() } : {}),
      ...(scope === 'publication' && targetId ? { publicationId: targetId.trim() } : {}),
    };

    try {
      navigator.serviceWorker.controller?.postMessage?.(payload);
    } catch {}

    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.getNotifications === 'function') {
        const list = await reg.getNotifications();
        for (const n of list) {
          if (matchesClearCriteria(n, payload)) n.close();
        }
      }
    } catch {}
  }

  public static syncAppBadge(totalUnread: number): void {
    if (typeof navigator === 'undefined') return;
    const nav = navigator as Navigator & {
      setAppBadge?: (contents?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    const count = Math.max(0, Math.floor(Number.isFinite(totalUnread) ? totalUnread : 0));
    try {
      if (count > 0 && typeof nav.setAppBadge === 'function') {
        void Promise.resolve(nav.setAppBadge(count)).catch(() => {});
      } else if (count <= 0 && typeof nav.clearAppBadge === 'function') {
        void Promise.resolve(nav.clearAppBadge()).catch(() => {});
      }
    } catch {}
  }
}
