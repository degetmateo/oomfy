import { LIMITS, Publication, ReplyMention } from '@oomfy/shared';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoThreadUnmentionRepository } from '../../infrastructure/repositories/mongo/MongoThreadUnmentionRepository.js';
import { PublicationThreadResolver } from '../../infrastructure/repositories/mongo/PublicationThreadResolver.js';
import { MentionNotificationHelper } from './MentionNotificationHelper.js';

function filterMentions(
  candidates: ReplyMention[],
  replierId: string,
  unmentionedIds: Set<string>,
  blockedLower: Set<string>,
  excludedLower: Set<string> = new Set(),
  lockedParentAuthorId?: string | null
): ReplyMention[] {
  const replierLower = replierId.toLowerCase();
  const lockedLower = lockedParentAuthorId ? lockedParentAuthorId.toLowerCase() : null;
  const seen = new Set<string>();
  const result: ReplyMention[] = [];
  for (const item of candidates) {
    const idStr = item?.id ? String(item.id) : '';
    const uname = item?.username ? String(item.username) : '';
    if (!idStr || !uname) continue;
    const key = idStr.toLowerCase();
    const unameLower = uname.toLowerCase();
    if (key === replierLower || unmentionedIds.has(key) || blockedLower.has(key) || seen.has(key)) continue;
    if (key !== lockedLower && (excludedLower.has(key) || excludedLower.has(unameLower))) continue;
    seen.add(key);
    result.push({ id: idStr, username: uname });
    if (result.length >= LIMITS.REPLY_MENTIONS_MAX) break;
  }
  return result;
}

export class ThreadMentionAccumulatorService {
  public static async resolveForReply(params: {
    parentPublication: Publication;
    replierId: string;
    threadRootId: string;
    excludedIdentifiers?: string[];
  }): Promise<{ replyMentions: ReplyMention[]; unmentionedIds: Set<string>; blockedIds: Set<string> }> {
    const { parentPublication, replierId, threadRootId, excludedIdentifiers } = params;
    const excludedLower = new Set((excludedIdentifiers || []).map((v) => v.trim().replace(/^@+/, '').toLowerCase()).filter(Boolean));
    const isConnected = MongoDatabase.isConnected();
    const [unmentionedEntries, blockedIds] = isConnected
      ? await Promise.all([
          MongoThreadUnmentionRepository.findByRootId(threadRootId),
          MongoBlockRepository.getBlockedRelationIds(replierId),
        ])
      : [[], new Set<string>()];
    const unmentionedIds = new Set(unmentionedEntries.map((e) => e.userId.toLowerCase()));
    const blockedLower = new Set(Array.from(blockedIds, (id) => id.toLowerCase()));

    const candidates: ReplyMention[] = [];
    if (parentPublication.author?.id && parentPublication.author?.username) {
      candidates.push({ id: parentPublication.author.id, username: parentPublication.author.username });
    }
    const bodyUsernames = [...MentionNotificationHelper.extractMentionedUsernames(parentPublication.content)];
    if (Array.isArray(parentPublication.reply_mentions)) {
      candidates.push(...parentPublication.reply_mentions);
    } else if (parentPublication.type === 'reply' && isConnected) {
      const ancestors = await PublicationThreadResolver.findAncestors(parentPublication, undefined, 20);
      for (const anc of [...ancestors].reverse()) {
        if (anc.author?.id && anc.author?.username) candidates.push({ id: anc.author.id, username: anc.author.username });
        bodyUsernames.push(...MentionNotificationHelper.extractMentionedUsernames(anc.content));
      }
    }

    if (bodyUsernames.length > 0 && isConnected) {
      const members = await MongoMemberRepository.findManyByUsernames(bodyUsernames);
      const byUsername = new Map(members.map((m) => [m.username.toLowerCase(), m]));
      for (const uname of bodyUsernames) {
        const m = byUsername.get(uname.toLowerCase());
        if (m) candidates.push({ id: m.id, username: m.username });
      }
    }

    return {
      replyMentions: filterMentions(candidates, replierId, unmentionedIds, blockedLower, excludedLower, parentPublication.author?.id),
      unmentionedIds,
      blockedIds,
    };
  }

  public static async resolveForThreadChain(params: {
    publications: Publication[];
    targetPublication: Publication | null;
    rootType: 'default' | 'reply' | 'quote';
    replierId: string;
    excludedIdentifiers?: string[];
  }): Promise<{ unmentionedIds: Set<string>; blockedIds: Set<string> }> {
    const { publications, targetPublication, rootType, replierId, excludedIdentifiers } = params;
    if (publications.length === 0) return { unmentionedIds: new Set(), blockedIds: new Set() };

    let blockedIds: Set<string>;
    let unmentionedIds = new Set<string>();
    if (rootType === 'reply' && targetPublication) {
      const threadRootId = targetPublication.root_publication_id || targetPublication.id;
      const resolved = await this.resolveForReply({
        parentPublication: targetPublication, replierId, threadRootId, excludedIdentifiers,
      });
      publications[0].reply_mentions = resolved.replyMentions;
      unmentionedIds = resolved.unmentionedIds;
      blockedIds = resolved.blockedIds;
    } else {
      blockedIds = await MongoBlockRepository.getBlockedRelationIds(replierId);
    }

    const blockedLower = new Set(Array.from(blockedIds, (id) => id.toLowerCase()));
    const priorUsernames = Array.from(
      new Set(publications.slice(0, -1).flatMap((p) => MentionNotificationHelper.extractMentionedUsernames(p.content)))
    );
    const members = priorUsernames.length > 0 ? await MongoMemberRepository.findManyByUsernames(priorUsernames) : [];
    const byUsername = new Map(members.map((m) => [m.username.toLowerCase(), m]));

    for (let i = 1; i < publications.length; i += 1) {
      const prev = publications[i - 1];
      const prevBodyMentions = MentionNotificationHelper.extractMentionedUsernames(prev.content)
        .map((uname) => byUsername.get(uname.toLowerCase()))
        .filter((m): m is NonNullable<typeof m> => Boolean(m))
        .map((m) => ({ id: m.id, username: m.username }));
      publications[i].reply_mentions = filterMentions(
        [...(prev.reply_mentions || []), ...prevBodyMentions],
        replierId,
        unmentionedIds,
        blockedLower
      );
    }

    return { unmentionedIds, blockedIds };
  }
}
