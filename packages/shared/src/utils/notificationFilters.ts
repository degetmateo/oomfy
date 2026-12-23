import { LIMITS } from '../constants/limits.js';
import type { Notification, NotificationTab } from '../types/notification.js';

export interface NotificationViewerContext {
  id?: string | null;
  username?: string | null;
}

const MENTION_REGEX = /(?<![a-zA-Z0-9_.])@([a-zA-Z0-9_]{3,20})(?![a-zA-Z0-9_])/g;

export function extractNotificationBodyMentions(content?: string | null): string[] {
  if (!content) return [];
  const seen = new Set<string>();
  const regex = new RegExp(MENTION_REGEX.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    seen.add(match[1].toLowerCase());
    if (seen.size >= LIMITS.MENTIONS_PER_POST_MAX) break;
  }
  return Array.from(seen);
}

export function matchesNotificationTab(
  notif: Notification,
  tab: NotificationTab,
  viewer?: NotificationViewerContext | null
): boolean {
  if (tab === 'all') return true;
  if (!notif.target_publication_id) return false;

  if (tab === 'quotes') {
    return notif.type === 'quote';
  }

  // tab === 'mentions'
  if (notif.type !== 'mention' && notif.type !== 'comment' && notif.type !== 'quote') {
    return false;
  }

  const pub = notif.target_publication;
  if (pub === null) return false;
  if (pub === undefined) {
    return notif.type === 'mention' || notif.type === 'comment';
  }

  const viewerIdLower = viewer?.id ? viewer.id.toLowerCase() : null;
  const viewerUnameLower = viewer?.username ? viewer.username.toLowerCase() : null;

  // 1. Any publication (default, quote, or reply) whose body mentions @viewer
  if (viewerUnameLower && extractNotificationBodyMentions(pub.content).includes(viewerUnameLower)) {
    return true;
  }

  // 2. Reply publication with active accumulated mention
  if (pub.type === 'reply') {
    const isUnmentioned =
      pub.is_unmentioned_in_thread === true ||
      Boolean(
        viewerUnameLower &&
        Array.isArray(pub.unmentioned_usernames) &&
        pub.unmentioned_usernames.some((u) => u.toLowerCase() === viewerUnameLower)
      );
    if (isUnmentioned) return false;

    if (Array.isArray(pub.reply_mentions)) {
      return pub.reply_mentions.some((m) => {
        if (!m) return false;
        const matchId = Boolean(viewerIdLower && m.id && m.id.toLowerCase() === viewerIdLower);
        const matchUname = Boolean(viewerUnameLower && m.username && m.username.toLowerCase() === viewerUnameLower);
        return matchId || matchUname;
      });
    }

    // Legacy reply without reply_mentions array
    return notif.type === 'comment' || notif.type === 'mention';
  }

  // 3. Any other non-reply publication explicitly dispatched as a mention
  return notif.type === 'mention';
}
