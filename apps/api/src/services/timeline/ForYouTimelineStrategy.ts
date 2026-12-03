import { ForYouCachePort } from '../../infrastructure/cache/ForYouCachePort.js';
import { ForYouCacheRegistry } from '../../infrastructure/cache/ForYouCacheRegistry.js';
import { MongoAffinityRepository } from '../../infrastructure/repositories/mongo/MongoAffinityRepository.js';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoFollowRepository } from '../../infrastructure/repositories/mongo/MongoFollowRepository.js';
import { MongoPublicationRepository } from '../../infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { ForYouCandidateRecall } from './ForYouCandidateRecall.js';
import { ForYouHardFilter } from './ForYouHardFilter.js';
import { ForYouScorer } from './ForYouScorer.js';
import { TimelineCursorCodec } from './TimelineCursorCodec.js';
import { TimelinePageResult, TimelineQueryContext, TimelineStrategy } from './TimelineStrategy.js';

export class ForYouTimelineStrategy implements TimelineStrategy {
  public readonly kind = 'foryou' as const;
  constructor(private readonly getCache: () => ForYouCachePort = () => ForYouCacheRegistry.get()) {}

  public async getPosts(ctx: TimelineQueryContext): Promise<TimelinePageResult> {
    const startMs = Date.now();
    const cache = this.getCache();
    const decoded = ctx.cursor ? TimelineCursorCodec.decode(ctx.cursor) : null;

    if (ctx.userId && (!decoded || decoded.mode === 'cache')) {
      const offset = decoded?.mode === 'cache' ? decoded.offset : 0;
      const slice = await cache.getFeedSlice(ctx.userId, offset, ctx.limit);
      if (slice && slice.ids.length > 0) {
        const items = await MongoPublicationRepository.findHydratedOrderedByIds(slice.ids, ctx.userId);
        const nextOffset = offset + slice.ids.length;
        const next_cursor = nextOffset < slice.total ? TimelineCursorCodec.encodeCache(nextOffset) : null;
        this.logEvent(ctx, true, false, 0, { topics: 0, network: 0, trending: 0, explore: 0 }, 0, items.length, startMs);
        return { items, next_cursor };
      }
    }

    const anchorMs = decoded?.mode === 'mongo' ? decoded.anchor_ts : Date.now();
    const anchorDate = new Date(anchorMs);
    const [topTopics, authorScores, followedIds, blockedAuthorIds] = ctx.userId
      ? await Promise.all([
          MongoAffinityRepository.getTopTopics(ctx.userId, 5),
          MongoAffinityRepository.getAuthorAffinities(ctx.userId, 100),
          MongoFollowRepository.getFollowedUserIds(ctx.userId),
          MongoBlockRepository.getBlockedRelationIds(ctx.userId),
        ])
      : [[], new Map<string, number>(), [], new Set<string>()];

    const topSlugs = topTopics.map((t) => t.topic_slug).filter(Boolean);
    const topicScores = new Map(topTopics.map((t) => [t.topic_slug, t.score]));
    const isColdStart = !ctx.userId || (topSlugs.length === 0 && followedIds.length === 0 && authorScores.size === 0);

    let windowHours = 72;
    const { candidates, poolCounts } = await ForYouCandidateRecall.recall({
      topTopicSlugs: topSlugs, followedIds, windowHours, anchorDate, cache,
    });
    const seenIds = ctx.userId ? await cache.getSeenIds(ctx.userId, candidates.map((c) => c.id)) : new Set<string>();
    let { kept, removedCount } = ForYouHardFilter.filter(candidates, { userId: ctx.userId, blockedAuthorIds, seenIds });

    if (kept.length < ctx.limit * 2) {
      for (const days of [14, null] as Array<number | null>) {
        windowHours = days === null ? -1 : days * 24;
        const fbDocs = await ForYouCandidateRecall.recallFallback(anchorDate, days, 150);
        const fbSeen = ctx.userId ? await cache.getSeenIds(ctx.userId, fbDocs.map((c) => c.id)) : new Set<string>();
        const res = ForYouHardFilter.filter(fbDocs, { userId: ctx.userId, blockedAuthorIds, seenIds: fbSeen });
        if (res.kept.length > kept.length) { kept = res.kept; removedCount += res.removedCount; }
        if (kept.length >= ctx.limit) break;
      }
    }

    const ranked = ForYouScorer.rank(kept, { anchorMs, topicScores, authorScores });
    if (ctx.userId && !decoded && ranked.length > 0) await cache.saveFeed(ctx.userId, ranked);

    let pageEntries = ranked;
    if (decoded?.mode === 'mongo') {
      pageEntries = ranked.filter((r) => r.score < decoded.score || (r.score === decoded.score && r.id < decoded.id));
    } else if (decoded?.mode === 'cache') {
      pageEntries = ranked.slice(decoded.offset);
    }

    const chosen = pageEntries.slice(0, ctx.limit);
    const items = await MongoPublicationRepository.findHydratedOrderedByIds(chosen.map((c) => c.id), ctx.userId);
    const hasMore = pageEntries.length > chosen.length && chosen.length > 0;
    const last = chosen[chosen.length - 1];
    const next_cursor = hasMore && last
      ? (ctx.userId && !decoded ? TimelineCursorCodec.encodeCache(chosen.length) : TimelineCursorCodec.encodeMongo(last.score, last.id, anchorMs))
      : null;

    this.logEvent(ctx, false, isColdStart, windowHours, poolCounts, removedCount, items.length, startMs);
    return { items, next_cursor };
  }

  private logEvent(ctx: TimelineQueryContext, cacheHit: boolean, isColdStart: boolean, windowHours: number, poolCounts: any, hardFilteredCount: number, returnedCount: number, startMs: number): void {
    console.info(JSON.stringify({
      event: 'for_you_feed_generated', request_id: ctx.requestId || null, is_authenticated: Boolean(ctx.userId),
      is_cold_start: isColdStart, cache_hit: cacheHit, window_hours: windowHours, pool_counts: poolCounts,
      hard_filtered_count: hardFilteredCount, returned_count: returnedCount, duration_ms: Date.now() - startMs,
    }));
  }
}
