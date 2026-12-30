import { Router } from 'express';
import {
  SystemSettingsUpdateSchema,
  AdminUserUpdateSchema,
  AdminUserStatusSchema,
  AdminUserRoleSchema,
  AdminUserQuerySchema,
  AdminPushBroadcastSchema,
  AdminCreateInviteSchema,
  AdminInviteQuerySchema,
  AdminResetCooldownSchema,
  AdminUpdateUserBadgesSchema,
  AdminUpdateLegalDocSchema,
  AdminMediaJobsQuerySchema,
  LegalDocKeyParamSchema,
  EntityIdParamSchema,
} from '@oomfy/shared';
import { AdminController } from '../controllers/AdminController.js';
import { AdminMediaController } from '../controllers/AdminMediaController.js';
import { AdminUserController } from '../controllers/AdminUserController.js';
import { AdminPushController } from '../controllers/AdminPushController.js';
import { AdminInviteController } from '../controllers/AdminInviteController.js';
import { LegalDocumentController } from '../controllers/LegalDocumentController.js';
import { AuthGuard } from '../middlewares/AuthGuard.js';
import { ValidateRequest } from '../middlewares/ValidateRequest.js';
import { createRateLimiter } from '../middlewares/RateLimiter.js';
import { IdempotencyGuard } from '../middlewares/IdempotencyGuard.js';

export const adminRouter = Router();
const adminLimiter = createRateLimiter({ windowMs: 60_000, max: 60, prefix: 'admin-ops' });

adminRouter.use(AuthGuard.requireAuth, AuthGuard.requireRole(['admin']), adminLimiter);

adminRouter.get('/settings', AdminController.getSettings);
adminRouter.put('/settings', ValidateRequest.body(SystemSettingsUpdateSchema), AdminController.updateSettings);

adminRouter.get('/users', ValidateRequest.query(AdminUserQuerySchema), AdminUserController.listUsers);
adminRouter.put('/users/:id', ValidateRequest.params(EntityIdParamSchema), ValidateRequest.body(AdminUserUpdateSchema), AdminUserController.updateUser);
adminRouter.put('/users/:id/status', ValidateRequest.params(EntityIdParamSchema), ValidateRequest.body(AdminUserStatusSchema), AdminUserController.setUserStatus);
adminRouter.put('/users/:id/role', ValidateRequest.params(EntityIdParamSchema), ValidateRequest.body(AdminUserRoleSchema), AdminUserController.setUserRole);
adminRouter.put('/users/:id/badges', ValidateRequest.params(EntityIdParamSchema), ValidateRequest.body(AdminUpdateUserBadgesSchema), AdminUserController.setUserBadges);
adminRouter.post('/users/:id/revoke-sessions', ValidateRequest.params(EntityIdParamSchema), AdminUserController.revokeUserSessions);

adminRouter.get('/invites', ValidateRequest.query(AdminInviteQuerySchema), AdminInviteController.list);
adminRouter.post('/invites', ValidateRequest.body(AdminCreateInviteSchema), IdempotencyGuard.protect({ scope: 'admin:invites-create' }), AdminInviteController.create);
adminRouter.delete('/invites/:id', ValidateRequest.params(EntityIdParamSchema), AdminInviteController.revoke);
adminRouter.post('/invites/cooldown/reset', ValidateRequest.body(AdminResetCooldownSchema), AdminInviteController.resetCooldown);

adminRouter.delete('/publications/:id', ValidateRequest.params(EntityIdParamSchema), AdminController.deletePublication);
adminRouter.get('/stats', AdminController.getStats);
adminRouter.post('/sessions/revoke-all', AdminController.revokeAllSessions);

adminRouter.get('/media-migration/stats', AdminMediaController.getStats);
adminRouter.get('/media-migration/jobs', ValidateRequest.query(AdminMediaJobsQuerySchema), AdminMediaController.listJobs);
adminRouter.post('/media-migration/retry-failed', AdminMediaController.retryFailed);
adminRouter.post('/media-migration/jobs/:id/retry', ValidateRequest.params(EntityIdParamSchema), AdminMediaController.retryJob);
adminRouter.post('/media-migration/run-now', AdminMediaController.runNow);

adminRouter.put(
  '/legal/:key',
  ValidateRequest.params(LegalDocKeyParamSchema),
  ValidateRequest.body(AdminUpdateLegalDocSchema),
  LegalDocumentController.updateAdmin
);

adminRouter.post('/notifications/push/broadcast', ValidateRequest.body(AdminPushBroadcastSchema), IdempotencyGuard.protect({ scope: 'admin:push-broadcast' }), AdminPushController.sendPush);
