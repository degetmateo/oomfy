import { LIMITS, Publication, ReplyMention } from '@oomfy/shared';

const MENTION_REGEX = /(?<![a-zA-Z0-9_.])@([a-zA-Z0-9_]{3,20})(?![a-zA-Z0-9_])/g;

export function extractBodyMentionUsernames(content?: string | null): string[] {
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

export function getEffectiveReplyMentions(
  post: Pick<Publication, 'reply_mentions' | 'unmentioned_usernames' | 'target_publication'>
): ReplyMention[] {
  const unmentioned = new Set((post.unmentioned_usernames || []).map((u) => u.toLowerCase()));
  if (Array.isArray(post.reply_mentions)) {
    return post.reply_mentions.filter((m) => m?.username && !unmentioned.has(m.username.toLowerCase()));
  }
  const targetAuthor = post.target_publication?.author;
  if (targetAuthor?.username && !unmentioned.has(targetAuthor.username.toLowerCase())) {
    return [{ id: targetAuthor.id || '', username: targetAuthor.username }];
  }
  return [];
}

export function computeNextReplyMentions(
  parent: Publication,
  viewerId?: string | null,
  viewerUsername?: string | null,
  excludedUsernames?: string[]
): ReplyMention[] {
  const unmentioned = new Set((parent.unmentioned_usernames || []).map((u) => u.toLowerCase()));
  const excluded = new Set((excludedUsernames || []).map((u) => u.trim().replace(/^@+/, '').toLowerCase()).filter(Boolean));
  const viewerIdLower = viewerId ? viewerId.toLowerCase() : null;
  const viewerUnameLower = viewerUsername ? viewerUsername.toLowerCase() : null;
  const parentAuthorIdLower = parent.author?.id ? parent.author.id.toLowerCase() : null;
  const parentAuthorUnameLower = parent.author?.username ? parent.author.username.toLowerCase() : null;
  const seenIds = new Set<string>();
  const seenUnames = new Set<string>();
  const result: ReplyMention[] = [];

  const push = (id: string, username: string) => {
    const unameLower = username.toLowerCase();
    const idLower = id ? id.toLowerCase() : '';
    if (!unameLower || unmentioned.has(unameLower)) return;
    if ((viewerIdLower && idLower === viewerIdLower) || (viewerUnameLower && unameLower === viewerUnameLower)) return;
    const isLockedParent =
      Boolean(parentAuthorIdLower && idLower === parentAuthorIdLower) ||
      Boolean(parentAuthorUnameLower && unameLower === parentAuthorUnameLower);
    if (!isLockedParent && (excluded.has(unameLower) || (idLower && excluded.has(idLower)))) return;
    if (seenUnames.has(unameLower) || (idLower && seenIds.has(idLower))) return;
    seenUnames.add(unameLower);
    if (idLower) seenIds.add(idLower);
    result.push({ id, username });
  };

  if (parent.author?.username) push(parent.author.id || '', parent.author.username);
  for (const m of parent.reply_mentions || []) push(m.id || '', m.username);
  for (const uname of extractBodyMentionUsernames(parent.content)) push('', uname);
  return result.slice(0, LIMITS.REPLY_MENTIONS_MAX);
}

export function canUserUnmentionFromPublication(
  post?: Publication | null,
  user?: { id: string; username: string } | null
): boolean {
  if (!post || !user || post.is_unmentioned_in_thread || post.type === 'shared') return false;
  const unameLower = user.username.toLowerCase();
  if ((post.unmentioned_usernames || []).some((u) => u.toLowerCase() === unameLower)) return false;

  const isBodyMentioned = extractBodyMentionUsernames(post.content).includes(unameLower);
  if (post.type !== 'reply') return isBodyMentioned;

  const userIdLower = user.id.toLowerCase();
  const isReplyAuthor = post.author?.id?.toLowerCase() === userIdLower;
  const isTargetAuthor = post.target_publication?.author?.id?.toLowerCase() === userIdLower;
  const isAccumulated = getEffectiveReplyMentions(post).some(
    (m) => (m.id && m.id.toLowerCase() === userIdLower) || m.username.toLowerCase() === unameLower
  );
  return isReplyAuthor || isBodyMentioned || isTargetAuthor || isAccumulated;
}

export function applyUnmentionToPublication(
  pub: Publication,
  threadRootId: string,
  userId: string,
  username: string
): Publication {
  const targetRoot = threadRootId.toLowerCase();
  const userLower = userId.toLowerCase();
  const unameLower = username.toLowerCase();
  let next = pub;

  if (pub.type !== 'shared' && String(pub.root_publication_id || pub.id || '').toLowerCase() === targetRoot) {
    const nextMentions = Array.isArray(pub.reply_mentions)
      ? pub.reply_mentions.filter((m) => m.id.toLowerCase() !== userLower && m.username.toLowerCase() !== unameLower)
      : pub.reply_mentions;
    const existing = pub.unmentioned_usernames || [];
    const hasUname = existing.some((u) => u.toLowerCase() === unameLower);
    const mentionsChanged = Boolean(Array.isArray(pub.reply_mentions) && Array.isArray(nextMentions) && nextMentions.length !== pub.reply_mentions.length);
    if (mentionsChanged || !hasUname || !pub.is_unmentioned_in_thread) {
      next = {
        ...next,
        ...(Array.isArray(nextMentions) ? { reply_mentions: nextMentions } : {}),
        unmentioned_usernames: hasUname ? existing : [...existing, unameLower],
        is_unmentioned_in_thread: true,
      };
    }
  }

  if (next.target_publication) {
    const mappedTarget = applyUnmentionToPublication(next.target_publication, threadRootId, userId, username);
    if (mappedTarget !== next.target_publication) next = { ...next, target_publication: mappedTarget };
  }
  if (next.author_thread_preview?.length) {
    const mapped = next.author_thread_preview.map((p) => applyUnmentionToPublication(p, threadRootId, userId, username));
    if (mapped.some((p, i) => p !== next.author_thread_preview![i])) next = { ...next, author_thread_preview: mapped };
  }
  if (next.subthread_preview?.length) {
    const mapped = next.subthread_preview.map((p) => applyUnmentionToPublication(p, threadRootId, userId, username));
    if (mapped.some((p, i) => p !== next.subthread_preview![i])) next = { ...next, subthread_preview: mapped };
  }
  return next;
}
