import { ForYouCachePort } from '../../infrastructure/cache/ForYouCachePort.js';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../../infrastructure/repositories/mongo/MongoIdHelper.js';
import { CANDIDATE_PROJECTION, ForYouTrendingService } from './ForYouTrendingService.js';

export interface RecallPoolCounts {
  topics: number;
  network: number;
  trending: number;
  explore: number;
}

export interface CandidateDoc {
  id: string;
  doc: any;
  pool: keyof RecallPoolCounts;
}

export class ForYouCandidateRecall {
  private static async loadByIds(ids: string[]): Promise<any[]> {
    if (ids.length === 0) return [];
    const filters = ids.flatMap((id) => MongoIdHelper.idFilter(id).$or);
    return MongoDatabase.getDb().collection('publications').find({ $or: filters }, { projection: CANDIDATE_PROJECTION }).toArray();
  }

  private static async recallNetwork(followedIds: string[], windowStart: Date, anchorDate: Date): Promise<any[]> {
    if (followedIds.length === 0) return [];
    const db = MongoDatabase.getDb();
    const authorVariants = followedIds.flatMap((id) => MongoIdHelper.idVariants(id));
    const [authorDocs, upvoteDocs] = await Promise.all([
      db.collection('publications')
        .find({
          type: { $in: ['default', 'quote'] },
          created_at: { $gte: windowStart, $lte: anchorDate },
          $or: [{ 'author.id': { $in: authorVariants } }, { 'author._id': { $in: authorVariants } }],
        }, { projection: CANDIDATE_PROJECTION })
        .sort({ created_at: -1 }).limit(70).toArray(),
      db.collection('upvotes')
        .find({ user_id: { $in: authorVariants }, created_at: { $gte: windowStart, $lte: anchorDate } }, { projection: { publication_id: 1 } })
        .sort({ created_at: -1 }).limit(60).toArray(),
    ]);
    const secondDegreeIds = Array.from(new Set(upvoteDocs.map((u: any) => u.publication_id?.toString()).filter(Boolean))) as string[];
    const likedDocs = await this.loadByIds(secondDegreeIds.slice(0, 40));
    return [...authorDocs, ...likedDocs];
  }

  private static async recallTopics(topSlugs: string[], windowStart: Date, anchorDate: Date, cache: ForYouCachePort): Promise<any[]> {
    if (topSlugs.length === 0) return [];
    const perTopic = Math.max(25, Math.ceil(200 / topSlugs.length));
    const idMap = await ForYouTrendingService.getTopicIdsMap(topSlugs, perTopic, windowStart, anchorDate, cache);
    const ids = Array.from(new Set(Array.from(idMap.values()).flat())).slice(0, 200);
    if (ids.length > 0) return this.loadByIds(ids);
    return MongoDatabase.getDb().collection('publications')
      .find({ 'topics.slug': { $in: topSlugs }, type: { $in: ['default', 'quote'] }, created_at: { $gte: windowStart, $lte: anchorDate } }, { projection: CANDIDATE_PROJECTION })
      .sort({ created_at: -1 }).limit(200).toArray();
  }

  private static async recallExplore(topSlugs: string[], anchorDate: Date): Promise<any[]> {
    const exploreStart = new Date(anchorDate.getTime() - 48 * 3_600_000);
    const filter: any = { type: { $in: ['default', 'quote'] }, created_at: { $gte: exploreStart, $lte: anchorDate } };
    if (topSlugs.length > 0) filter['topics.slug'] = { $nin: topSlugs };
    return MongoDatabase.getDb().collection('publications')
      .find(filter, { projection: CANDIDATE_PROJECTION })
      .sort({ upvote_count: -1, created_at: -1 }).limit(40).toArray();
  }

  public static async recall(params: {
    topTopicSlugs: string[]; followedIds: string[]; windowHours: number; anchorDate: Date; cache: ForYouCachePort;
  }): Promise<{ candidates: CandidateDoc[]; poolCounts: RecallPoolCounts }> {
    const windowStart = new Date(params.anchorDate.getTime() - params.windowHours * 3_600_000);
    const [topicDocs, networkDocs, globalIds, exploreDocs] = await Promise.all([
      this.recallTopics(params.topTopicSlugs, windowStart, params.anchorDate, params.cache),
      this.recallNetwork(params.followedIds, windowStart, params.anchorDate),
      ForYouTrendingService.getGlobalIds(60, windowStart, params.anchorDate, params.cache),
      this.recallExplore(params.topTopicSlugs, params.anchorDate),
    ]);
    const trendingDocs = await this.loadByIds(globalIds);

    const seen = new Set<string>();
    const candidates: CandidateDoc[] = [];
    const poolCounts: RecallPoolCounts = { topics: 0, network: 0, trending: 0, explore: 0 };
    const addPool = (docs: any[], pool: keyof RecallPoolCounts, cap: number) => {
      for (const doc of docs) {
        if (poolCounts[pool] >= cap) break;
        const id = doc._id ? doc._id.toString() : String(doc.id || '');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        poolCounts[pool] += 1;
        candidates.push({ id, doc, pool });
      }
    };
    addPool(topicDocs, 'topics', 200);
    addPool(networkDocs, 'network', 100);
    addPool(trendingDocs, 'trending', 60);
    addPool(exploreDocs, 'explore', 40);
    return { candidates, poolCounts };
  }

  public static async recallFallback(anchorDate: Date, windowDays: number | null, limit = 150): Promise<CandidateDoc[]> {
    const filter: any = { type: { $in: ['default', 'quote'] } };
    filter.created_at = windowDays !== null
      ? { $gte: new Date(anchorDate.getTime() - windowDays * 24 * 3_600_000), $lte: anchorDate }
      : { $lte: anchorDate };
    const docs = await MongoDatabase.getDb().collection('publications')
      .find(filter, { projection: CANDIDATE_PROJECTION })
      .sort({ created_at: -1 }).limit(limit).toArray();
    return docs.map((doc: any) => ({ id: doc._id ? doc._id.toString() : String(doc.id), doc, pool: 'trending' as const }));
  }
}
