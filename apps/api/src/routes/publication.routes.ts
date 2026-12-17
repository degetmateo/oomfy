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

const upload = multer({ limits: { fileSize: LIMITS.MEDIA_GIF_MAX_BYTES }, fileFilter: imageFileFilter });
const threadUpload = multer({ limits: { fileSize: LIMITS.MEDIA_GIF_MAX_BYTES, files: LIMITS.THREAD_MAX_TOTAL_IMAGES }, fileFilter: imageFileFilter });
const threadFields = Array.from({ length: LIMITS.THREAD_POSTS_MAX }, (_, i) => ({ name: `images_${i}`, maxCount: LIMITS.POST_IMAGES_MAX }));
const router = Router();
const writeLimiter = createRateLimiter({ windowMs: 60_000, max: 25, prefix: 'pub-write' });
const highlightLimiter = createRateLimiter({ windowMs: 60_000, max: 60, prefix: 'pub-highlights' });

router.get('/', AuthGuard.optionalAuth, ValidateRequest.query(QueryPublicationSchema), PublicationController.getFeed);
router.get('/highlights/weekly', AuthGuard.requireAuth, highlightLimiter, PublicationController.getWeeklyTop);
router.post('/threads', AuthGuard.requireAuth, writeLimiter, threadUpload.fields(threadFields), validateUploadedImages, ValidateRequest.bodyForUserOrAdmin(CreateThreadFormSchema, CreateThreadAdminFormSchema), PublicationThreadController.create);
router.get('/:id/interactions/quotes', AuthGuard.requireAuth, ValidateRequest.params(EntityIdParamSchema), ValidateRequest.query(PaginationQuerySchema), PublicationInteractionsController.getQuotes);
router.get('/:id/interactions/shares', AuthGuard.requireAuth, ValidateRequest.params(EntityIdParamSchema), ValidateRequest.query(PaginationQuerySchema), PublicationInteractionsController.getShares);
router.get('/:id/interactions/likes', AuthGuard.requireAuth, ValidateRequest.params(EntityIdParamSchema), ValidateRequest.query(PaginationQuerySchema), PublicationInteractionsController.getLikes);
router.get('/:id/interactions/upvotes', AuthGuard.requireAuth, ValidateRequest.params(EntityIdParamSchema), ValidateRequest.query(PaginationQuerySchema), PublicationInteractionsController.getLikes);
router.get('/:id/ancestors', AuthGuard.requireAuth, ValidateRequest.params(EntityIdParamSchema), PublicationController.getAncestors);
router.get('/:id/subthread', AuthGuard.requireAuth, ValidateRequest.params(EntityIdParamSchema), ValidateRequest.query(SubthreadQuerySchema), PublicationController.getSubthread);
router.get('/:id', AuthGuard.optionalAuth, ValidateRequest.params(EntityIdParamSchema), PublicationController.getById);
router.post('/:id/pin', AuthGuard.requireAuth, writeLimiter, ValidateRequest.params(EntityIdParamSchema), PublicationPinController.pin);
router.delete('/:id/pin', AuthGuard.requireAuth, writeLimiter, ValidateRequest.params(EntityIdParamSchema), PublicationPinController.unpin);
router.post('/:id/unmention', AuthGuard.requireAuth, writeLimiter, ValidateRequest.params(EntityIdParamSchema), PublicationController.unmention);
router.post('/:id/poll/vote', AuthGuard.requireAuth, writeLimiter, ValidateRequest.params(EntityIdParamSchema), ValidateRequest.body(VotePollSchema), PollController.vote);
router.post('/', AuthGuard.requireAuth, writeLimiter, upload.array('images', 4), validateUploadedImages, ValidateRequest.bodyForUserOrAdmin(CreatePublicationFormSchema, CreatePublicationAdminFormSchema), PublicationController.create);
router.delete('/:id', AuthGuard.requireAuth, writeLimiter, ValidateRequest.params(EntityIdParamSchema), PublicationController.delete);

export default router;
