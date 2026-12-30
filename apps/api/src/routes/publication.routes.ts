import { Router } from 'express';
import multer from 'multer';
import {
  CreatePublicationFormSchema, CreatePublicationAdminFormSchema,
  CreateThreadFormSchema, CreateThreadAdminFormSchema, QueryPublicationSchema,
  SubthreadQuerySchema, EntityIdParamSchema, PaginationQuerySchema, VotePollSchema, LIMITS,
} from '@oomfy/shared';
import { PublicationController } from '../controllers/PublicationController.js';
import { PublicationThreadController } from '../controllers/PublicationThreadController.js';
import { PublicationInteractionsController } from '../controllers/PublicationInteractionsController.js';
import { PublicationPinController } from '../controllers/PublicationPinController.js';
import { PollController } from '../controllers/PollController.js';
import { AuthGuard } from '../middlewares/AuthGuard.js';
import { ValidateRequest } from '../middlewares/ValidateRequest.js';
import { imageFileFilter, validateUploadedImages } from '../middlewares/FileUploadGuard.js';
import { createRateLimiter } from '../middlewares/RateLimiter.js';
import { IdempotencyGuard } from '../middlewares/IdempotencyGuard.js';
import { TurnstileGuard } from '../middlewares/TurnstileGuard.js';
import { RateLimitConfig } from '../config/RateLimitConfig.js';

const upload = multer({ limits: { fileSize: LIMITS.MEDIA_GIF_MAX_BYTES }, fileFilter: imageFileFilter });
const threadUpload = multer({ limits: { fileSize: LIMITS.MEDIA_GIF_MAX_BYTES, files: LIMITS.THREAD_MAX_TOTAL_IMAGES }, fileFilter: imageFileFilter });
const threadFields = Array.from({ length: LIMITS.THREAD_POSTS_MAX }, (_, i) => ({ name: `images_${i}`, maxCount: LIMITS.POST_IMAGES_MAX }));
const router = Router();
const postWriteLimiter = createRateLimiter(RateLimitConfig.POLICIES.POST_CREATE);
const postOrCommentLimiter = createRateLimiter({
  ...RateLimitConfig.POLICIES.POST_CREATE,
  resolvePolicy: (req) =>
    req.body?.type === 'reply' || Boolean(req.body?.target_id)
      ? RateLimitConfig.POLICIES.COMMENT_CREATE
      : RateLimitConfig.POLICIES.POST_CREATE,
});
const writeLimiter = createRateLimiter({ windowMs: 60_000, max: 25, prefix: 'pub-write', keyBy: 'both' });
const readLimiter = createRateLimiter(RateLimitConfig.POLICIES.READ_STANDARD);
const highlightLimiter = createRateLimiter({ windowMs: 60_000, max: 60, prefix: 'pub-highlights', keyBy: 'user-or-ip' });
const stepUpGuard = TurnstileGuard.requireStepUpIfFlagged();

router.get('/', AuthGuard.optionalAuth, readLimiter, ValidateRequest.query(QueryPublicationSchema), PublicationController.getFeed);
router.get('/highlights/weekly', AuthGuard.requireAuth, highlightLimiter, PublicationController.getWeeklyTop);
router.post('/threads', AuthGuard.requireAuth, postWriteLimiter, stepUpGuard, threadUpload.fields(threadFields), validateUploadedImages, ValidateRequest.bodyForUserOrAdmin(CreateThreadFormSchema, CreateThreadAdminFormSchema), IdempotencyGuard.protect({ scope: 'publications:create-thread' }), PublicationThreadController.create);
router.get('/:id/interactions/quotes', AuthGuard.requireAuth, ValidateRequest.params(EntityIdParamSchema), ValidateRequest.query(PaginationQuerySchema), PublicationInteractionsController.getQuotes);
router.get('/:id/interactions/shares', AuthGuard.requireAuth, ValidateRequest.params(EntityIdParamSchema), ValidateRequest.query(PaginationQuerySchema), PublicationInteractionsController.getShares);
router.get('/:id/interactions/likes', AuthGuard.requireAuth, ValidateRequest.params(EntityIdParamSchema), ValidateRequest.query(PaginationQuerySchema), PublicationInteractionsController.getLikes);
router.get('/:id/interactions/upvotes', AuthGuard.requireAuth, ValidateRequest.params(EntityIdParamSchema), ValidateRequest.query(PaginationQuerySchema), PublicationInteractionsController.getLikes);
router.get('/:id/ancestors', AuthGuard.requireAuth, ValidateRequest.params(EntityIdParamSchema), PublicationController.getAncestors);
router.get('/:id/subthread', AuthGuard.requireAuth, ValidateRequest.params(EntityIdParamSchema), ValidateRequest.query(SubthreadQuerySchema), PublicationController.getSubthread);
router.get('/:id', AuthGuard.optionalAuth, readLimiter, ValidateRequest.params(EntityIdParamSchema), PublicationController.getById);
router.post('/:id/pin', AuthGuard.requireAuth, writeLimiter, ValidateRequest.params(EntityIdParamSchema), PublicationPinController.pin);
router.delete('/:id/pin', AuthGuard.requireAuth, writeLimiter, ValidateRequest.params(EntityIdParamSchema), PublicationPinController.unpin);
router.post('/:id/unmention', AuthGuard.requireAuth, writeLimiter, ValidateRequest.params(EntityIdParamSchema), PublicationController.unmention);
router.post('/:id/poll/vote', AuthGuard.requireAuth, writeLimiter, stepUpGuard, ValidateRequest.params(EntityIdParamSchema), ValidateRequest.body(VotePollSchema), IdempotencyGuard.protect({ scope: 'publications:poll-vote' }), PollController.vote);
router.post('/', AuthGuard.requireAuth, upload.array('images', 4), postOrCommentLimiter, stepUpGuard, validateUploadedImages, ValidateRequest.bodyForUserOrAdmin(CreatePublicationFormSchema, CreatePublicationAdminFormSchema), IdempotencyGuard.protect({ scope: 'publications:create' }), PublicationController.create);
router.delete('/:id', AuthGuard.requireAuth, writeLimiter, ValidateRequest.params(EntityIdParamSchema), PublicationController.delete);

export default router;
