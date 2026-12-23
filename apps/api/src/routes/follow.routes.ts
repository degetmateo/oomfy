import { Router } from 'express';
import { UsernameParamSchema, PaginationQuerySchema } from '@oomfy/shared';
import { FollowController } from '../controllers/FollowController.js';
import { BlockController } from '../controllers/BlockController.js';
import { AuthGuard } from '../middlewares/AuthGuard.js';
import { ValidateRequest } from '../middlewares/ValidateRequest.js';
import { createRateLimiter } from '../middlewares/RateLimiter.js';
import { TurnstileGuard } from '../middlewares/TurnstileGuard.js';
import { RateLimitConfig } from '../config/RateLimitConfig.js';

const router = Router();
const followWriteLimiter = createRateLimiter(RateLimitConfig.POLICIES.FOLLOW_WRITE);
const stepUpGuard = TurnstileGuard.requireStepUpIfFlagged();

router.get('/online', AuthGuard.requireAuth, FollowController.getOnlineFollowing);
router.post('/:username/block', AuthGuard.requireAuth, followWriteLimiter, ValidateRequest.params(UsernameParamSchema), BlockController.block);
router.delete('/:username/block', AuthGuard.requireAuth, followWriteLimiter, ValidateRequest.params(UsernameParamSchema), BlockController.unblock);
router.delete('/followers/:username', AuthGuard.requireAuth, followWriteLimiter, ValidateRequest.params(UsernameParamSchema), FollowController.removeFollower);
router.post('/:username', AuthGuard.requireAuth, followWriteLimiter, stepUpGuard, ValidateRequest.params(UsernameParamSchema), FollowController.follow);
router.delete('/:username', AuthGuard.requireAuth, followWriteLimiter, ValidateRequest.params(UsernameParamSchema), FollowController.unfollow);
router.get('/:username/followers', AuthGuard.optionalAuth, ValidateRequest.params(UsernameParamSchema), ValidateRequest.query(PaginationQuerySchema), FollowController.getFollowers);
router.get('/:username/followed', AuthGuard.optionalAuth, ValidateRequest.params(UsernameParamSchema), ValidateRequest.query(PaginationQuerySchema), FollowController.getFollowed);
router.get('/:username/following', AuthGuard.optionalAuth, ValidateRequest.params(UsernameParamSchema), ValidateRequest.query(PaginationQuerySchema), FollowController.getFollowed);

export default router;
