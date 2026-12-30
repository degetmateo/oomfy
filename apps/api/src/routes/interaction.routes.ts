import { Router } from 'express';
import { PublicationIdParamSchema } from '@oomfy/shared';
import { InteractionController } from '../controllers/InteractionController.js';
import { AuthGuard } from '../middlewares/AuthGuard.js';
import { ValidateRequest } from '../middlewares/ValidateRequest.js';
import { createRateLimiter } from '../middlewares/RateLimiter.js';
import { IdempotencyGuard } from '../middlewares/IdempotencyGuard.js';
import { TurnstileGuard } from '../middlewares/TurnstileGuard.js';
import { RateLimitConfig } from '../config/RateLimitConfig.js';

const router = Router();
const likeWriteLimiter = createRateLimiter(RateLimitConfig.POLICIES.LIKE_WRITE);
const stepUpGuard = TurnstileGuard.requireStepUpIfFlagged();

router.use(AuthGuard.requireAuth, likeWriteLimiter);

router.post('/:publicationId/upvote', stepUpGuard, ValidateRequest.params(PublicationIdParamSchema), InteractionController.upvote);
router.delete('/:publicationId/upvote', ValidateRequest.params(PublicationIdParamSchema), InteractionController.downvote);
router.post('/:publicationId/share', stepUpGuard, ValidateRequest.params(PublicationIdParamSchema), IdempotencyGuard.protect({ scope: 'interactions:share' }), InteractionController.share);
router.delete('/:publicationId/share', ValidateRequest.params(PublicationIdParamSchema), InteractionController.unshare);

export default router;
