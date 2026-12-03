import { MongoPublicationRepository } from '../../infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { TimelinePageResult, TimelineQueryContext, TimelineStrategy } from './TimelineStrategy.js';

export class FollowingTimelineStrategy implements TimelineStrategy {
  public readonly kind = 'following' as const;

  public async getPosts(ctx: TimelineQueryContext): Promise<TimelinePageResult> {
    if (!ctx.userId) return { items: [], next_cursor: null };
    const items = await MongoPublicationRepository.findFeed({
      feed: 'following',
      olderId: ctx.olderId || ctx.cursor || null,
      limit: ctx.limit,
      userId: ctx.userId,
    });
    const next_cursor = items.length >= ctx.limit ? items[items.length - 1]?.id ?? null : null;
    return { items, next_cursor };
  }
}
