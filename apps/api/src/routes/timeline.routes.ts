import { Router } from 'express';
import { RecordTimelineViewsSchema, TimelineQuerySchema } from '@oomfy/shared';
import { TimelineController } from '../controllers/TimelineController.js';
import { AuthGuard } from '../middlewares/AuthGuard.js';
import { ValidateRequest } from '../middlewares/ValidateRequest.js';
import { createRateLimiter } from '../middlewares/RateLimiter.js';

const router = Router();
const forYouLimiter = createRateLimiter({ windowMs: 60_000, max: 60, prefix: 'timeline-fy' });
const viewsLimiter = createRateLimiter({ windowMs: 60_000, max: 60, prefix: 'timeline-views' });

router.get('/for-you', AuthGuard.optionalAuth, forYouLimiter, ValidateRequest.query(TimelineQuerySchema), TimelineController.getForYou);
router.get('/global', AuthGuard.optionalAuth, ValidateRequest.query(TimelineQuerySchema), TimelineController.getGlobal);
router.get('/following', AuthGuard.requireAuth, ValidateRequest.query(TimelineQuerySchema), TimelineController.getFollowing);
router.post('/views', AuthGuard.requireAuth, viewsLimiter, ValidateRequest.body(RecordTimelineViewsSchema), TimelineController.recordViews);

export default router;
