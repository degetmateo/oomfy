import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { ForYouCachePort, RankedEntry } from '../../infrastructure/cache/ForYouCachePort.js';
import { ForYouCacheRegistry } from '../../infrastructure/cache/ForYouCacheRegistry.js';

export const CANDIDATE_PROJECTION = {
  _id: 1, id: 1, author: 1, type: 1, created_at: 1, topics: 1,
  upvotes_count: 1, upvote_count: 1, comments_count: 1, comment_count: 1,
  shares_count: 1, share_count: 1, quotes_count: 1, quote_count: 1, views_count: 1,
} as const;

function computeTrendScore(doc: any, nowMs: number): number {
  const likes = Math.max(0, doc.upvotes_count || 0, doc.upvote_count || 0);
  const replies = Math.max(0, doc.comments_count || 0, doc.comment_count || 0);
  const reposts = Math.max(0, doc.shares_count || 0, doc.share_count || 0) + Math.max(0, doc.quotes_count || 0, doc.quote_count || 0);
  const engagement = likes + replies * 3 + reposts * 4;
  const createdMs = doc.created_at ? new Date(doc.created_at).getTime() : nowMs;
  const hours = Math.max(0, (nowMs - createdMs) / 3_600_000);
  return Math.log10(engagement + 1) / Math.pow(hours + 2, 1.5);
}

export class ForYouTrendingService {
  private static inflight = new Map<string, Promise<RankedEntry[]>>();

  private static coalesce(key: string, loader: () => Promise<RankedEntry[]>): Promise<RankedEntry[]> {
    const existing = this.inflight.get(key);
    if (existing) return existing;
    const pending = loader().finally(() => {
      if (this.inflight.get(key) === pending) this.inflight.delete(key);
    });
    this.inflight.set(key, pending);
    return pending;
  }

  public static clearInflight(): void {
    this.inflight.clear();
  }

  public static async getGlobalIds(
    limit: number,
    windowStart: Date,
    anchorDate: Date,
    cache: ForYouCachePort = ForYouCacheRegistry.get()
  ): Promise<string[]> {
    const cached = await cache.getTrendingGlobal(limit);
    if (cached && cached.length > 0) return cached;

    const entries = await this.coalesce('global', async () => {
      const nowMs = anchorDate.getTime();
      const docs = await MongoDatabase.getDb()
        .collection('publications')
        .find({ type: { $in: ['default', 'quote'] }, created_at: { $gte: windowStart, $lte: anchorDate } }, { projection: CANDIDATE_PROJECTION })
        .sort({ upvote_count: -1, created_at: -1 })
        .limit(200)
        .toArray();
      const ranked: RankedEntry[] = docs
        .map((d: any) => ({ id: d._id ? d._id.toString() : String(d.id), score: computeTrendScore(d, nowMs) }))
        .sort((a, b) => b.score - a.score);
      await cache.saveTrendingGlobal(ranked);
      return ranked;
    });
    return entries.slice(0, limit).map((e) => e.id);
  }

  public static async getTopicIdsMap(
    slugs: string[],
    perTopicLimit: number,
    windowStart: Date,
    anchorDate: Date,
    cache: ForYouCachePort = ForYouCacheRegistry.get()
  ): Promise<Map<string, string[]>> {
    const unique = Array.from(new Set(slugs.filter(Boolean)));
    if (unique.length === 0) return new Map();

    const cached = await cache.getTrendingByTopics(unique, perTopicLimit);
    const missing = unique.filter((s) => !cached.has(s));
    if (missing.length === 0) return cached;

    await Promise.all(
      missing.map(async (slug) => {
        const entries = await this.coalesce(`topic:${slug}`, async () => {
          const nowMs = anchorDate.getTime();
          const docs = await MongoDatabase.getDb()
            .collection('publications')
            .find(
              { 'topics.slug': slug, type: { $in: ['default', 'quote'] }, created_at: { $gte: windowStart, $lte: anchorDate } },
              { projection: CANDIDATE_PROJECTION }
            )
            .sort({ created_at: -1 })
            .limit(100)
            .toArray();
          const ranked: RankedEntry[] = docs
            .map((d: any) => ({ id: d._id ? d._id.toString() : String(d.id), score: computeTrendScore(d, nowMs) }))
            .sort((a, b) => b.score - a.score);
          await cache.saveTrendingTopic(slug, ranked);
          return ranked;
        });
        if (entries.length > 0) cached.set(slug, entries.slice(0, perTopicLimit).map((e) => e.id));
      })
    );
    return cached;
  }
}
