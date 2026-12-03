import { RecordTimelineViewsInput } from '@oomfy/shared';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { ForYouCachePort } from '../../infrastructure/cache/ForYouCachePort.js';
import { ForYouCacheRegistry } from '../../infrastructure/cache/ForYouCacheRegistry.js';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../../infrastructure/repositories/mongo/MongoIdHelper.js';
import { AffinityUpdateService } from '../topics/AffinityUpdateService.js';

const DWELL_THRESHOLD_MS = 3000;

export class TimelineViewTrackingService {
  public static async recordBatch(
    userId: string,
    input: RecordTimelineViewsInput,
    cache: ForYouCachePort = ForYouCacheRegistry.get()
  ): Promise<{ accepted: number }> {
    const maxDwellById = new Map<string, number>();
    for (const item of input.items) {
      const prev = maxDwellById.get(item.publication_id) ?? -1;
      if (item.dwell_ms > prev) maxDwellById.set(item.publication_id, item.dwell_ms);
    }

    const uniqueIds = Array.from(maxDwellById.keys());
    if (uniqueIds.length === 0) return { accepted: 0 };

    await cache.markSeen(userId, uniqueIds);

    const dwellIds = uniqueIds.filter((id) => (maxDwellById.get(id) ?? 0) >= DWELL_THRESHOLD_MS);
    BackgroundTaskDispatcher.dispatch(`timeline:views:${userId}`, async () => {
      const filters = uniqueIds.flatMap((id) => MongoIdHelper.idFilter(id).$or);
      await MongoDatabase.getDb()
        .collection('publications')
        .updateMany({ $or: filters }, { $inc: { views_count: 1 } });
    });

    if (dwellIds.length > 0) {
      AffinityUpdateService.dispatchDwellViews(userId, dwellIds);
    }

    return { accepted: uniqueIds.length };
  }
}
