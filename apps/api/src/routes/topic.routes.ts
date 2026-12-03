import { Router } from 'express';
import { UpdateTopicInterestsSchema } from '@oomfy/shared';
import { TopicController } from '../controllers/TopicController.js';
import { AuthGuard } from '../middlewares/AuthGuard.js';
import { ValidateRequest } from '../middlewares/ValidateRequest.js';
import { createRateLimiter } from '../middlewares/RateLimiter.js';

const router = Router();
const writeLimiter = createRateLimiter({ windowMs: 60_000, max: 30, prefix: 'topic-write' });

router.get('/', AuthGuard.optionalAuth, TopicController.list);
router.get('/me', AuthGuard.requireAuth, TopicController.getMine);
router.put(
  '/me/interests',
  AuthGuard.requireAuth,
  writeLimiter,
  ValidateRequest.body(UpdateTopicInterestsSchema),
  TopicController.updateInterests
);

export default router;
