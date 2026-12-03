import { MongoPublicationRepository } from '../../infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { TimelinePageResult, TimelineQueryContext, TimelineStrategy } from './TimelineStrategy.js';

export class GlobalTimelineStrategy implements TimelineStrategy {
  public readonly kind = 'global' as const;

  public async getPosts(ctx: TimelineQueryContext): Promise<TimelinePageResult> {
    const items = await MongoPublicationRepository.findFeed({
      feed: 'global',
      olderId: ctx.olderId || ctx.cursor || null,
      limit: ctx.limit,
      userId: ctx.userId,
    });
    const next_cursor = items.length >= ctx.limit ? items[items.length - 1]?.id ?? null : null;
    return { items, next_cursor };
  }
}
