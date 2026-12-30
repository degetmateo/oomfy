import { INTERACTION_SCORE_WEIGHTS } from '@oomfy/shared';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';
import { MongoIdHelper } from './MongoIdHelper.js';
import { computeRecencyMultiplier } from '../../../services/users/SuggestedMemberScorer.js';
import { MongoSuggestionGraphHelper, SocialGraphSignals } from './MongoSuggestionGraphHelper.js';

export interface RecentInteractionSignals {
  decayedAffinity: Map<string, number>;
  decayedEvents: Map<string, number>;
  candidateIds: Set<string>;
}
export interface ActivityAndTopicSignals {
  recentPosts: Map<string, number>;
  recentEngagement: Map<string, number>;
  sharedTopics: Map<string, number>;
}

const NOTIF_EVENT_WEIGHTS: Record<string, number> = { comment: 2.0, quote: 2.0, share: 1.5, mention: 1.5, upvote: 1.0, follow: 1.0 };
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

function toIdString(val: unknown): string {
  if (val && typeof val === 'object' && 'toUUID' in val && typeof (val as { toUUID: () => { toString: () => string } }).toUUID === 'function') {
    try {
      return (val as { toUUID: () => { toString: () => string } }).toUUID().toString();
    } catch { /* fall back to String */ }
  }
  return val ? String(val) : '';
}

export class MongoSuggestionSignalsRepository {
  public static getSocialGraphSignals(viewerId: string, viewerFollowing: string[], excludedSet: Set<string>): Promise<SocialGraphSignals> {
    return MongoSuggestionGraphHelper.getSocialGraphSignals(viewerId, viewerFollowing, excludedSet);
  }

  public static async getRecentInteractionSignals(viewerId: string, excludedSet: Set<string>, nowMs: number): Promise<RecentInteractionSignals> {
    const db = MongoDatabase.getDb();
    const vVars = MongoIdHelper.idVariants(viewerId);
    const [affDocs, notifDocs] = await Promise.all([
      db.collection<any>('user_author_affinity').find({ $or: [{ user_id: { $in: vVars } }, { author_id: { $in: vVars } }] }, { projection: { user_id: 1, author_id: 1, score: 1, last_interaction_at: 1 } }).limit(200).toArray(),
      db.collection<any>('notifications').find({ $or: [{ recipient_id: { $in: vVars } }, { 'sender.id': { $in: vVars } }, { 'sender._id': { $in: vVars } }, { actor_ids: { $in: vVars } }] }, { projection: { recipient_id: 1, 'sender.id': 1, 'sender._id': 1, actor_ids: 1, type: 1, created_at: 1 } }).sort({ _id: -1 }).limit(200).toArray(),
    ]);
    const decayedAffinity = new Map<string, number>();
    const decayedEvents = new Map<string, number>();
    const candidateIds = new Set<string>();

    for (const d of affDocs) {
      const uid = d.user_id ? String(d.user_id) : '';
      const aid = d.author_id ? String(d.author_id) : '';
      const isOut = uid === viewerId;
      const cid = isOut ? aid : uid;
      const rawScore = Number(d.score || 0);
      if (!cid || excludedSet.has(cid) || rawScore <= 0) continue;
      decayedAffinity.set(cid, (decayedAffinity.get(cid) ?? 0) + rawScore * (isOut ? 1.0 : 0.8) * computeRecencyMultiplier(d.last_interaction_at, nowMs));
      candidateIds.add(cid);
    }
    for (const n of notifDocs) {
      const ms = n.created_at ? new Date(n.created_at).getTime() : NaN;
      if (Number.isNaN(ms) || nowMs - ms > THIRTY_DAYS_MS) continue;
      const val = (NOTIF_EVENT_WEIGHTS[String(n.type || '')] ?? 1.0) * computeRecencyMultiplier(new Date(ms), nowMs);
      const rid = n.recipient_id ? String(n.recipient_id) : '';
      const actors = new Set<string>([
        ...(n.sender?._id ? [String(n.sender._id)] : []),
        ...(n.sender?.id ? [String(n.sender.id)] : []),
        ...(Array.isArray(n.actor_ids) ? n.actor_ids.map((x: unknown) => String(x)) : []),
      ]);
      for (const cid of rid === viewerId ? Array.from(actors) : (rid ? [rid] : [])) {
        if (!cid || excludedSet.has(cid)) continue;
        decayedEvents.set(cid, (decayedEvents.get(cid) ?? 0) + val);
        candidateIds.add(cid);
      }
    }
    return { decayedAffinity, decayedEvents, candidateIds };
  }

  public static async getCandidateActivityAndTopics(viewerId: string, candidateIds: string[], nowMs: number): Promise<ActivityAndTopicSignals> {
    const recentPosts = new Map<string, number>();
    const recentEngagement = new Map<string, number>();
    const sharedTopics = new Map<string, number>();
    if (candidateIds.length === 0) return { recentPosts, recentEngagement, sharedTopics };

    const db = MongoDatabase.getDb();
    const candVars = candidateIds.flatMap((id) => MongoIdHelper.idVariants(id));
    const [pubStats, viewerTopics] = await Promise.all([
      db.collection<any>('publications').aggregate([
        { $match: { type: { $in: ['default', 'quote'] }, created_at: { $gte: new Date(nowMs - FOURTEEN_DAYS_MS), $lte: new Date(nowMs) }, $or: [{ 'author.id': { $in: candVars } }, { 'author._id': { $in: candVars } }] } },
        { $project: { aid: { $ifNull: ['$author.id', '$author._id'] }, likes: { $max: [0, { $ifNull: ['$upvotes_count', 0] }, { $ifNull: ['$upvote_count', 0] }] }, comments: { $max: [0, { $ifNull: ['$comments_count', 0] }, { $ifNull: ['$comment_count', 0] }] }, shares: { $max: [0, { $ifNull: ['$shares_count', 0] }, { $ifNull: ['$share_count', 0] }] }, quotes: { $max: [0, { $ifNull: ['$quotes_count', 0] }, { $ifNull: ['$quote_count', 0] }] } } },
        { $group: { _id: '$aid', posts: { $sum: 1 }, engagement: { $sum: { $add: [{ $multiply: ['$likes', INTERACTION_SCORE_WEIGHTS.LIKE] }, { $multiply: ['$comments', INTERACTION_SCORE_WEIGHTS.COMMENT] }, { $multiply: ['$shares', INTERACTION_SCORE_WEIGHTS.SHARE] }, { $multiply: ['$quotes', INTERACTION_SCORE_WEIGHTS.QUOTE] }] } } } },
      ]).toArray(),
      db.collection<any>('user_topic_affinity').find({ user_id: { $in: MongoIdHelper.idVariants(viewerId) }, score: { $gt: 0 } }, { projection: { topic_id: 1 } }).sort({ score: -1 }).limit(8).toArray(),
    ]);
    for (const r of pubStats) {
      const aid = toIdString(r._id);
      if (aid) {
        recentPosts.set(aid, (recentPosts.get(aid) ?? 0) + Number(r.posts || 0));
        recentEngagement.set(aid, (recentEngagement.get(aid) ?? 0) + Number(r.engagement || 0));
      }
    }
    const topicVars = viewerTopics.map((t) => t.topic_id).filter(Boolean).flatMap((tid) => MongoIdHelper.idVariants(toIdString(tid)));
    if (topicVars.length > 0) {
      const overlaps = await db.collection<any>('user_topic_affinity').aggregate([
        { $match: { user_id: { $in: candVars }, topic_id: { $in: topicVars }, score: { $gt: 0 } } },
        { $group: { _id: '$user_id', shared: { $sum: 1 } } },
      ]).toArray();
      for (const o of overlaps) {
        const uid = toIdString(o._id);
        if (uid) sharedTopics.set(uid, (sharedTopics.get(uid) ?? 0) + Number(o.shared || 0));
      }
    }
    return { recentPosts, recentEngagement, sharedTopics };
  }
}
