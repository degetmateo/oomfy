import { Router } from 'express';
import {
  AddRadioTrackSchema,
  CreateRadioSchema,
  ListRadiosQuerySchema,
  RadioControlSchema,
  RadioRoomIdParamSchema,
} from '@oomfy/shared';
import { RadioController } from '../controllers/RadioController.js';
import { AuthGuard } from '../middlewares/AuthGuard.js';
import { createRateLimiter } from '../middlewares/RateLimiter.js';
import { IdempotencyGuard } from '../middlewares/IdempotencyGuard.js';
import { ValidateRequest } from '../middlewares/ValidateRequest.js';

const router = Router();
const radioWriteLimiter = createRateLimiter({ windowMs: 60_000, max: 30, prefix: 'radios-write' });

router.get('/', AuthGuard.requireAuth, ValidateRequest.query(ListRadiosQuerySchema), RadioController.list);
router.get('/:roomId', AuthGuard.requireAuth, ValidateRequest.params(RadioRoomIdParamSchema), RadioController.getOne);
router.post('/', AuthGuard.requireAuth, radioWriteLimiter, ValidateRequest.body(CreateRadioSchema), IdempotencyGuard.protect({ scope: 'radios:create' }), RadioController.create);
router.delete('/:roomId', AuthGuard.requireAuth, radioWriteLimiter, ValidateRequest.params(RadioRoomIdParamSchema), RadioController.end);
router.post('/:roomId/queue', AuthGuard.requireAuth, radioWriteLimiter, ValidateRequest.params(RadioRoomIdParamSchema), ValidateRequest.body(AddRadioTrackSchema), IdempotencyGuard.protect({ scope: 'radios:queue-add' }), RadioController.addTrack);
router.delete('/:roomId/queue/:itemId', AuthGuard.requireAuth, radioWriteLimiter, ValidateRequest.params(RadioRoomIdParamSchema), RadioController.removeTrack);
router.post('/:roomId/control', AuthGuard.requireAuth, radioWriteLimiter, ValidateRequest.params(RadioRoomIdParamSchema), ValidateRequest.body(RadioControlSchema), IdempotencyGuard.protect({ scope: 'radios:control' }), RadioController.control);

export default router;
