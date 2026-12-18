import { AuthorSnapshot, Notification, PublicUser } from '@oomfy/shared';

export interface NotificationPagination {
  hasMore: boolean;
  nextCursor: string | null;
}

export interface MergeNotificationOptions {
  isAuthoritative: boolean;
  fetchedAt: number;
  lastMarkedReadAt: number;
  existingRealtimeAt: number;
}

export function safeNotifTimeMs(raw?: string | null): number {
  if (!raw) return 0;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function getNotificationGroupKey(n: Notification): string | null {
  if ((n.type !== 'upvote' && n.type !== 'share') || !n.target_publication_id) return null;
  return `${n.type}:${String(n.target_publication_id).toLowerCase()}`;
}

export function compareNotificationsDesc(
  a: Notification,
  b: Notification,
  receivedSeq: Map<string, number>
): number {
  const diff = safeNotifTimeMs(b.created_at) - safeNotifTimeMs(a.created_at);
  if (diff !== 0) return diff;
  const seqDiff = (receivedSeq.get(b.id) ?? 0) - (receivedSeq.get(a.id) ?? 0);
  if (seqDiff !== 0) return seqDiff;
  return b.id.localeCompare(a.id);
}

export function mergeNotificationEntity(
  existing: Notification | undefined,
  incoming: Notification,
  opts: MergeNotificationOptions
): Notification {
  let merged: Notification;
  if (!existing) {
    merged = { ...incoming };
  } else {
    const existingTs = safeNotifTimeMs(existing.created_at);
    const incomingTs = safeNotifTimeMs(incoming.created_at);
    const existingCount = existing.actors_count ?? existing.actors?.length ?? 1;
    const incomingCount = incoming.actors_count ?? incoming.actors?.length ?? 1;
    const targetPub = incoming.target_publication !== undefined ? incoming.target_publication : existing.target_publication;

    if (!opts.isAuthoritative && existingTs >= incomingTs && existingCount >= incomingCount) {
      merged = {
        ...existing,
        ...(existing.target_publication === undefined && incoming.target_publication !== undefined
          ? { target_publication: incoming.target_publication }
          : {}),
      };
    } else if (opts.isAuthoritative && opts.existingRealtimeAt > opts.fetchedAt && existingTs > incomingTs) {
      merged = {
        ...incoming,
        sender: existing.sender,
        actors: existing.actors,
        actor_ids: existing.actor_ids,
        actors_count: Math.max(existingCount, incomingCount),
        created_at: existing.created_at,
        status: existing.status === 'seen' || incoming.status === 'seen' ? 'seen' : 'pending',
        ...(targetPub !== undefined ? { target_publication: targetPub } : {}),
      };
    } else {
      merged = {
        ...existing,
        ...incoming,
        ...(targetPub !== undefined ? { target_publication: targetPub } : {}),
      };
    }
  }

  if (opts.lastMarkedReadAt >= opts.fetchedAt && safeNotifTimeMs(merged.created_at) <= opts.lastMarkedReadAt) {
    merged = { ...merged, status: 'seen' };
  }
  return merged;
}

export function findMatchingNotificationId(
  byId: Map<string, Notification>,
  incoming: Notification
): string | null {
  if (byId.has(incoming.id)) return incoming.id;
  const gKey = getNotificationGroupKey(incoming);
  if (!gKey) return null;
  for (const [id, candidate] of byId.entries()) {
    if (getNotificationGroupKey(candidate) === gKey) return id;
  }
  return null;
}

export function syncNotificationActor(n: Notification, user: PublicUser): Notification | null {
  const matches = (a?: AuthorSnapshot | null) =>
    Boolean(a && (a.id === user.id || a.username?.toLowerCase() === user.username.toLowerCase()));
  const patch = (a: AuthorSnapshot): AuthorSnapshot => ({
    ...a, name: user.name, username: user.username, icon_url: user.icon_url, banner_url: user.banner_url, role: user.role,
  });
  const senderMatch = matches(n.sender);
  const actorsMatch = Array.isArray(n.actors) && n.actors.some(matches);
  if (!senderMatch && !actorsMatch) return null;
  return {
    ...n,
    sender: senderMatch ? patch(n.sender) : n.sender,
    ...(Array.isArray(n.actors) ? { actors: n.actors.map((a) => (matches(a) ? patch(a) : a)) } : {}),
  };
}
