import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';
import { MongoIdHelper } from './MongoIdHelper.js';

export interface SocialGraphSignals {
  followsYouSet: Set<string>;
  followedByFollowing: Map<string, number>;
  followedByFollowers: Map<string, number>;
  sharedFollowing: Map<string, number>;
  mutualCounts: Map<string, number>;
  candidateIds: Set<string>;
}

const EDGE_PROJECTION = { follower_id: 1, 'follower.id': 1, followed_id: 1, 'followed.id': 1 } as const;

function idStr(primary: unknown, nested?: unknown): string {
  const val = primary ?? nested;
  return val ? String(val) : '';
}

function recordSignal(
  targetId: string,
  connectorId: string,
  excludedSet: Set<string>,
  counter: Map<string, number>,
  mutualConnectors: Map<string, Set<string>>,
  candidateIds: Set<string>
): void {
  if (!targetId || excludedSet.has(targetId)) return;
  counter.set(targetId, (counter.get(targetId) ?? 0) + 1);
  if (connectorId) {
    let set = mutualConnectors.get(targetId);
    if (!set) { set = new Set<string>(); mutualConnectors.set(targetId, set); }
    set.add(connectorId);
  }
  candidateIds.add(targetId);
}

export class MongoSuggestionGraphHelper {
  public static async getSocialGraphSignals(
    viewerId: string,
    viewerFollowing: string[],
    excludedSet: Set<string>
  ): Promise<SocialGraphSignals> {
    const followsCol = MongoDatabase.getDb().collection<any>('follows');
    const viewerVars = MongoIdHelper.idVariants(viewerId);
    const followerDocs = await followsCol
      .find({ $or: [{ followed_id: { $in: viewerVars } }, { 'followed.id': { $in: viewerVars } }] }, { projection: { follower_id: 1, 'follower.id': 1 } })
      .limit(250)
      .toArray();

    const followsYouSet = new Set<string>();
    const viewerFollowers: string[] = [];
    for (const d of followerDocs) {
      const fid = idStr(d.follower_id, d.follower?.id);
      if (fid && fid !== viewerId) {
        viewerFollowers.push(fid);
        if (!excludedSet.has(fid)) followsYouSet.add(fid);
      }
    }

    const followingVars = viewerFollowing.flatMap((id) => MongoIdHelper.idVariants(id));
    const followerVars = viewerFollowers.flatMap((id) => MongoIdHelper.idVariants(id));
    const [byFollowing, byFollowers, sharedDocs] = await Promise.all([
      followingVars.length ? followsCol.find({ $or: [{ follower_id: { $in: followingVars } }, { 'follower.id': { $in: followingVars } }] }, { projection: EDGE_PROJECTION }).limit(1000).toArray() : Promise.resolve([]),
      followerVars.length ? followsCol.find({ $or: [{ follower_id: { $in: followerVars } }, { 'follower.id': { $in: followerVars } }] }, { projection: EDGE_PROJECTION }).limit(1000).toArray() : Promise.resolve([]),
      followingVars.length ? followsCol.find({ $or: [{ followed_id: { $in: followingVars } }, { 'followed.id': { $in: followingVars } }] }, { projection: EDGE_PROJECTION }).limit(1000).toArray() : Promise.resolve([]),
    ]);

    const followedByFollowing = new Map<string, number>();
    const followedByFollowers = new Map<string, number>();
    const sharedFollowing = new Map<string, number>();
    const mutualConnectors = new Map<string, Set<string>>();
    const candidateIds = new Set<string>(followsYouSet);

    for (const d of byFollowing) recordSignal(idStr(d.followed_id, d.followed?.id), idStr(d.follower_id, d.follower?.id), excludedSet, followedByFollowing, mutualConnectors, candidateIds);
    for (const d of byFollowers) recordSignal(idStr(d.followed_id, d.followed?.id), idStr(d.follower_id, d.follower?.id), excludedSet, followedByFollowers, mutualConnectors, candidateIds);
    for (const d of sharedDocs) recordSignal(idStr(d.follower_id, d.follower?.id), idStr(d.followed_id, d.followed?.id), excludedSet, sharedFollowing, mutualConnectors, candidateIds);

    const mutualCounts = new Map<string, number>();
    for (const [cid, set] of mutualConnectors.entries()) mutualCounts.set(cid, set.size);

    return { followsYouSet, followedByFollowing, followedByFollowers, sharedFollowing, mutualCounts, candidateIds };
  }
}
