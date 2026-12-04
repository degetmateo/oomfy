import { Router } from 'express';
import { InviteController } from '../controllers/InviteController.js';
import { AuthGuard } from '../middlewares/AuthGuard.js';
import { createRateLimiter } from '../middlewares/RateLimiter.js';

const router = Router();
const generateLimiter = createRateLimiter({ windowMs: 60_000, max: 15, prefix: 'invite-gen' });

router.use(AuthGuard.requireAuth);
router.get('/me', InviteController.getMyInvites);
router.post('/me', generateLimiter, InviteController.generateMyInvite);

export default router;
