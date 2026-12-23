import { UnauthorizedError } from '../../errors/AppError.js';
import { ForYouCachePort } from '../../infrastructure/cache/ForYouCachePort.js';
import { ForYouCacheRegistry } from '../../infrastructure/cache/ForYouCacheRegistry.js';
import { MongoAffinityRepository } from '../../infrastructure/repositories/mongo/MongoAffinityRepository.js';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoFollowRepository } from '../../infrastructure/repositories/mongo/MongoFollowRepository.js';
import { MongoPublicationRepository } from '../../infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { ShadowbanVisibilityService } from '../security/ShadowbanVisibilityService.js';
import { ForYouBackfillHelper } from './ForYouBackfillHelper.js';
import { ForYouCandidateRecall } from './ForYouCandidateRecall.js';
import { ForYouHardFilter } from './ForYouHardFilter.js';
import { ForYouScorer } from './ForYouScorer.js';
import { TimelineCursorCodec } from './TimelineCursorCodec.js';
import { TimelinePageResult, TimelineQueryContext, TimelineStrategy } from './TimelineStrategy.js';

export class ForYouTimelineStrategy implements TimelineStrategy {
  public readonly kind = 'foryou' as const;
  constructor(private readonly getCache: () => ForYouCachePort = () => ForYouCacheRegistry.get()) {}

  public async getPosts(ctx: TimelineQueryContext): Promise<TimelinePageResult> {
    if (!ctx.userId) throw new UnauthorizedError('Inicia sesión para ver tu timeline Para ti.');
    const startMs = Date.now();
    const cache = this.getCache();
    const decoded = ctx.cursor ? TimelineCursorCodec.decode(ctx.cursor) : null;

    const shadowExcluded = new Set(await ShadowbanVisibilityService.getExcludedIdsForViewer(ctx.userId));

    if (!decoded || decoded.mode === 'cache') {
      const offset = decoded?.mode === 'cache' ? decoded.offset : 0;
      const slice = await cache.getFeedSlice(ctx.userId, offset, ctx.limit);
      if (slice && slice.ids.length > 0) {
        const rawItems = await MongoPublicationRepository.findHydratedOrderedByIds(slice.ids, ctx.userId);
        const items = shadowExcluded.size > 0
          ? rawItems.filter((p) => !shadowExcluded.has(String(p.author?.id || '').toLowerCase()))
          : rawItems;
        const nextOffset = offset + slice.ids.length;
        const next_cursor = nextOffset < slice.total
          ? TimelineCursorCodec.encodeCache(nextOffset)
          : TimelineCursorCodec.encodeBackfill(null, 'unseen', 0);
        this.logEvent(ctx, true, false, 0, { topics: 0, network: 0, trending: 0, explore: 0 }, 0, items.length, startMs);
        return { items, next_cursor };
      }
    }

    const anchorMs = decoded?.mode === 'mongo' ? decoded.anchor_ts : Date.now();
    const anchorDate = new Date(anchorMs);
    const [topTopics, authorScores, followedIds, rawBlockedAuthorIds] = await Promise.all([
      MongoAffinityRepository.getTopTopics(ctx.userId, 5),
      MongoAffinityRepository.getAuthorAffinities(ctx.userId, 100),
      MongoFollowRepository.getFollowedUserIds(ctx.userId),
      MongoBlockRepository.getBlockedRelationIds(ctx.userId),
    ]);
    const blockedAuthorIds = new Set([...rawBlockedAuthorIds, ...shadowExcluded]);
    const topicScores = new Map(topTopics.map((t) => [t.topic_slug, t.score]));

    if (decoded?.mode === 'backfill') {
      const fb = await ForYouBackfillHelper.fetchPage({
        userId: ctx.userId, limit: ctx.limit, olderId: decoded.older_id, pass: decoded.pass, cycle: decoded.cycle,
        blockedAuthorIds, topicScores, authorScores, cache,
      });
      const items = await MongoPublicationRepository.findHydratedOrderedByIds(fb.ids, ctx.userId);
      this.logEvent(ctx, false, false, -1, { topics: 0, network: 0, trending: 0, explore: 0 }, 0, items.length, startMs);
      return { items, next_cursor: fb.next_cursor };
    }

    const topSlugs = topTopics.map((t) => t.topic_slug).filter(Boolean);
    const isColdStart = topSlugs.length === 0 && followedIds.length === 0 && authorScores.size === 0;
    let windowHours = 72;
    const { candidates, poolCounts } = await ForYouCandidateRecall.recall({
      topTopicSlugs: topSlugs, followedIds, windowHours, anchorDate, cache,
    });
    const seenIds = await cache.getSeenIds(ctx.userId, candidates.map((c) => c.id));
    let { kept, removedCount } = ForYouHardFilter.filter(candidates, { userId: ctx.userId, blockedAuthorIds, seenIds });

    if (kept.length < ctx.limit * 2) {
      for (const days of [14, null] as Array<number | null>) {
        windowHours = days === null ? -1 : days * 24;
        const fbDocs = await ForYouCandidateRecall.recallFallback(anchorDate, days, 150);
        const fbSeen = await cache.getSeenIds(ctx.userId, fbDocs.map((c) => c.id));
        const res = ForYouHardFilter.filter(fbDocs, { userId: ctx.userId, blockedAuthorIds, seenIds: fbSeen });
        if (res.kept.length > kept.length) { kept = res.kept; removedCount += res.removedCount; }
        if (kept.length >= ctx.limit) break;
      }
    }

    const ranked = ForYouScorer.rank(kept, { anchorMs, topicScores, authorScores });
    if (!decoded && ranked.length > 0) await cache.saveFeed(ctx.userId, ranked);

    let chosenIds = ranked.slice(0, ctx.limit).map((c) => c.id);
    let next_cursor: string | null = ranked.length > chosenIds.length && !decoded
      ? TimelineCursorCodec.encodeCache(chosenIds.length)
      : null;

    if (chosenIds.length < ctx.limit) {
      const bf = await ForYouBackfillHelper.fetchPage({
        userId: ctx.userId, limit: ctx.limit - chosenIds.length, olderId: null, pass: 'unseen', cycle: 0,
        blockedAuthorIds, topicScores, authorScores, cache,
      });
      const existing = new Set(chosenIds);
      chosenIds = [...chosenIds, ...bf.ids.filter((id) => !existing.has(id))];
      next_cursor = bf.next_cursor;
    } else if (!next_cursor) {
      next_cursor = TimelineCursorCodec.encodeBackfill(null, 'unseen', 0);
    }

    const items = await MongoPublicationRepository.findHydratedOrderedByIds(chosenIds, ctx.userId);
    this.logEvent(ctx, false, isColdStart, windowHours, poolCounts, removedCount, items.length, startMs);
    return { items, next_cursor };
  }

  private logEvent(ctx: TimelineQueryContext, cacheHit: boolean, isColdStart: boolean, windowHours: number, poolCounts: any, hardFilteredCount: number, returnedCount: number, startMs: number): void {
    console.info(JSON.stringify({
      event: 'for_you_feed_generated', request_id: ctx.requestId || null, is_authenticated: true,
      is_cold_start: isColdStart, cache_hit: cacheHit, window_hours: windowHours, pool_counts: poolCounts,
      hard_filtered_count: hardFilteredCount, returned_count: returnedCount, duration_ms: Date.now() - startMs,
    }));
  }
}
