import { Notification } from '@oomfy/shared';
import { getNotificationGroupKey } from '../models/notificationModelHelpers.js';
import { useInAppNotificationStore } from '../stores/inAppNotificationStore.js';

function isPageVisibleWithoutDialog(): boolean {
  if (typeof document === 'undefined') return true;
  if (document.visibilityState !== 'visible') return false;
  return !document.querySelector('dialog[open]');
}

export function shouldShowInAppNotifToast(isViewingNotifications: boolean): boolean {
  if (isViewingNotifications) return false;
  return isPageVisibleWithoutDialog();
}

function describeNotificationAction(notif: Notification): string {
  const count = Math.max(1, notif.actors_count || 1);
  const others = count - 1;
  switch (notif.type) {
    case 'upvote':
      return others > 0
        ? `y ${others} más dieron me gusta`
        : 'dio me gusta a tu publicación';
    case 'share':
      return others > 0
        ? `y ${others} más compartieron tu post`
        : 'compartió tu publicación';
    case 'comment':
      return 'respondió a tu publicación';
    case 'quote':
      return 'citó tu publicación';
    case 'follow':
      return 'comenzó a seguirte';
    case 'mention':
      return notif.target_publication_id ? 'te mencionó en una publicación' : 'te mencionó en un mensaje';
    default:
      return 'te envió una notificación';
  }
}

export function enqueueInAppNotificationToast(notif: Notification): void {
  if (!notif?.id || !notif.sender?.username) return;
  const senderName = notif.sender.name || `@${notif.sender.username}`;
  const groupKey = getNotificationGroupKey(notif);
  const dedupeKey = groupKey || `notif:${notif.id}`;
  const excerpt = notif.target_publication?.content?.trim().slice(0, 90) || undefined;
  const href = notif.target_publication_id
    ? `/publication/${notif.target_publication_id}`
    : notif.type === 'mention'
      ? '/chats'
      : `/${notif.sender.username}`;

  useInAppNotificationStore.getState().pushToast({
    dedupeKey,
    kind: 'notification',
    title: `${senderName} ${describeNotificationAction(notif)}`,
    body: excerpt,
    avatarUrl: notif.sender.icon_url || `/members/${notif.sender.username}/icon`,
    username: notif.sender.username,
    href,
  });
}

export function enqueueInAppChatToast(
  msg: any,
  currentUserId: string,
  isChatActive: boolean
): void {
  if (!msg?.chat_id || !msg?.id || isChatActive || msg.sender_id === currentUserId) return;
  if (!isPageVisibleWithoutDialog()) return;

  const username = msg.sender?.username || 'usuario';
  const senderName = msg.sender?.name || `@${username}`;
  const body =
    String(msg.content || '').trim().slice(0, 90) ||
    (msg.quoted_publication
      ? 'Compartió una publicación'
      : msg.gif_url
        ? 'GIF'
        : msg.media_urls?.length
          ? 'Imagen'
          : 'Nuevo mensaje');

  useInAppNotificationStore.getState().pushToast({
    dedupeKey: `chat:${msg.chat_id}`,
    kind: 'chat',
    title: `${senderName} te envió un mensaje`,
    body,
    avatarUrl: msg.sender?.icon_url || `/members/${username}/icon`,
    username,
    href: `/chats?id=${msg.chat_id}`,
  });
}
