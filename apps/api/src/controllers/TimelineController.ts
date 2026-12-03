import { Request, Response, NextFunction } from 'express';
import { TimelineKind } from '@oomfy/shared';
import { FollowingTimelineStrategy } from '../services/timeline/FollowingTimelineStrategy.js';
import { ForYouTimelineStrategy } from '../services/timeline/ForYouTimelineStrategy.js';
import { GlobalTimelineStrategy } from '../services/timeline/GlobalTimelineStrategy.js';
import { TimelineStrategyRegistry } from '../services/timeline/TimelineStrategy.js';
import { TimelineViewTrackingService } from '../services/timeline/TimelineViewTrackingService.js';

const registry = new TimelineStrategyRegistry([
  new ForYouTimelineStrategy(),
  new GlobalTimelineStrategy(),
  new FollowingTimelineStrategy(),
]);

export class TimelineController {
  private static async handleFeed(kind: TimelineKind, req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const q = req.query as any;
      const result = await registry.get(kind).getPosts({
        userId: req.user?.id,
        cursor: q.cursor ?? null,
        olderId: q.older_id ?? null,
        limit: Number(q.limit) || 20,
        requestId: req.headers['x-request-id'] ? String(req.headers['x-request-id']) : undefined,
      });
      res.status(200).json({ success: true, data: result.items, next_cursor: result.next_cursor });
    } catch (err) {
      next(err);
    }
  }

  public static getForYou = (req: Request, res: Response, next: NextFunction) =>
    TimelineController.handleFeed('foryou', req, res, next);

  public static getGlobal = (req: Request, res: Response, next: NextFunction) =>
    TimelineController.handleFeed('global', req, res, next);

  public static getFollowing = (req: Request, res: Response, next: NextFunction) =>
    TimelineController.handleFeed('following', req, res, next);

  public static async recordViews(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await TimelineViewTrackingService.recordBatch(req.user!.id, req.body);
      res.status(202).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }
}
