import { ForYouCachePort } from '../../infrastructure/cache/ForYouCachePort.js';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../../infrastructure/repositories/mongo/MongoIdHelper.js';
import { CANDIDATE_PROJECTION } from './ForYouTrendingService.js';
import { ForYouScorer } from './ForYouScorer.js';
import { TimelineCursorCodec } from './TimelineCursorCodec.js';

export interface BackfillParams {
  userId: string;
  limit: number;
  olderId: string | null;
  pass: 'unseen' | 'recycled';
  cycle: number;
  blockedAuthorIds: Set<string>;
  topicScores: Map<string, number>;
  authorScores: Map<string, number>;
  cache: ForYouCachePort;
}

export class ForYouBackfillHelper {
  private static async scanChunk(col: any, olderId: string | null, excludedVariants: any[], chunkLimit: number): Promise<any[]> {
    const query: any = { type: { $in: ['default', 'quote'] } };
    if (excludedVariants.length > 0) {
      query['author.id'] = { $nin: excludedVariants };
      query['author._id'] = { $nin: excludedVariants };
    }
    if (olderId) {
      const olderDoc = await col.findOne(MongoIdHelper.idFilter(olderId), { projection: { created_at: 1 } });
      if (olderDoc?.created_at) {
        const d = new Date(olderDoc.created_at);
        query.$and = [{ $or: [{ created_at: { $lt: d } }, { created_at: { $lt: d.toISOString() } }] }];
      } else {
        query._id = { $lt: MongoIdHelper.toMongoId(olderId) };
      }
    }
    return col.find(query, { projection: CANDIDATE_PROJECTION }).sort({ created_at: -1, _id: -1 }).limit(chunkLimit).toArray();
  }

  public static async fetchPage(params: BackfillParams): Promise<{ ids: string[]; next_cursor: string | null }> {
    const col = MongoDatabase.getDb().collection('publications');
    const excludedVariants = [params.userId, ...params.blockedAuthorIds].flatMap((id) => MongoIdHelper.idVariants(id));
    const chunkLimit = Math.max(params.limit * 3, 30);
    const chosenIds: string[] = [];
    const chosenSet = new Set<string>();

    let pass = params.pass;
    let cycle = params.cycle;
    let scanOlderId = params.olderId;
    let nextCursor: string | null = null;
    const anchorMs = Date.now();

    for (let step = 0; step < 5 && chosenIds.length < params.limit; step++) {
      const docs = await this.scanChunk(col, scanOlderId, excludedVariants, chunkLimit);
      if (docs.length === 0) {
        if (pass === 'unseen') {
          pass = 'recycled';
          scanOlderId = null;
          cycle += 1;
          continue;
        }
        if (scanOlderId !== null) {
          scanOlderId = null;
          cycle += 1;
          nextCursor = TimelineCursorCodec.encodeBackfill(null, 'recycled', cycle);
          continue;
        }
        nextCursor = null;
        break;
      }

      const rawIds = docs.map((d: any) => (d._id ? d._id.toString() : String(d.id)));
      const seenSet = pass === 'unseen' ? await params.cache.getSeenIds(params.userId, rawIds) : new Set<string>();
      const candidates = docs
        .map((doc: any, i: number) => ({ id: rawIds[i], doc, pool: 'trending' as const }))
        .filter((c: any) => !chosenSet.has(c.id) && !seenSet.has(c.id));

      const ranked = ForYouScorer.rank(candidates, { anchorMs, topicScores: params.topicScores, authorScores: params.authorScores });
      for (const item of ranked) {
        if (chosenIds.length >= params.limit) break;
        chosenIds.push(item.id);
        chosenSet.add(item.id);
      }

      const lastRawId = rawIds[rawIds.length - 1];
      const hitEnd = docs.length < chunkLimit;
      if (hitEnd) {
        if (pass === 'unseen') {
          pass = 'recycled';
          scanOlderId = null;
          cycle += 1;
          nextCursor = TimelineCursorCodec.encodeBackfill(null, 'recycled', cycle);
        } else {
          nextCursor = TimelineCursorCodec.encodeBackfill(null, 'recycled', cycle + 1);
          break;
        }
      } else {
        scanOlderId = lastRawId;
        nextCursor = TimelineCursorCodec.encodeBackfill(lastRawId, pass, cycle);
      }
    }

    return { ids: chosenIds, next_cursor: chosenIds.length > 0 ? nextCursor : null };
  }
}
