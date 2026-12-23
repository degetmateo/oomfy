import { Router } from 'express';
import { RecordTimelineViewsSchema, TimelineQuerySchema } from '@oomfy/shared';
import { TimelineController } from '../controllers/TimelineController.js';
import { AuthGuard } from '../middlewares/AuthGuard.js';
import { ValidateRequest } from '../middlewares/ValidateRequest.js';
import { createRateLimiter } from '../middlewares/RateLimiter.js';
import { RateLimitConfig } from '../config/RateLimitConfig.js';

const router = Router();
const readLimiter = createRateLimiter(RateLimitConfig.POLICIES.READ_STANDARD);
const viewsLimiter = createRateLimiter({ windowMs: 60_000, max: 60, prefix: 'timeline-views', keyBy: 'user-or-ip' });

router.get('/for-you', AuthGuard.requireAuth, readLimiter, ValidateRequest.query(TimelineQuerySchema), TimelineController.getForYou);
router.get('/global', AuthGuard.requireAuth, readLimiter, ValidateRequest.query(TimelineQuerySchema), TimelineController.getGlobal);
router.get('/following', AuthGuard.requireAuth, readLimiter, ValidateRequest.query(TimelineQuerySchema), TimelineController.getFollowing);
router.post('/views', AuthGuard.requireAuth, viewsLimiter, ValidateRequest.body(RecordTimelineViewsSchema), TimelineController.recordViews);

export default router;
