import { Request, Response, NextFunction, Router } from 'express';
import {
  PasskeyIdParamSchema,
  PasskeyLoginOptionsSchema,
  PasskeyLoginVerifySchema,
  PasskeyReauthVerifySchema,
  PasskeyRegisterOptionsSchema,
  PasskeyRegisterVerifySchema,
  PasskeyRenameSchema,
} from '@oomfy/shared';
import { AuthGuard } from '../middlewares/AuthGuard.js';
import { ValidateRequest } from '../middlewares/ValidateRequest.js';
import { createRateLimiter } from '../middlewares/RateLimiter.js';
import { RateLimitConfig } from '../config/RateLimitConfig.js';
import { PasskeyController } from '../controllers/PasskeyController.js';
import { BadRequestError } from '../errors/AppError.js';

const router = Router();

const requireJsonContentType = (req: Request, _res: Response, next: NextFunction): void => {
  const contentType = req.headers['content-type'];
  if (contentType && !contentType.toLowerCase().includes('application/json')) {
    return next(new BadRequestError('Content-Type application/json requerido.'));
  }
  next();
};

const loginOptionsLimiter = createRateLimiter(RateLimitConfig.POLICIES.PASSKEY_LOGIN_OPTIONS);
const loginVerifyLimiter = createRateLimiter(RateLimitConfig.POLICIES.PASSKEY_LOGIN_VERIFY);
const registerLimiter = createRateLimiter(RateLimitConfig.POLICIES.PASSKEY_REGISTER);
const reauthLimiter = createRateLimiter(RateLimitConfig.POLICIES.AUTH_REAUTH);
const readLimiter = createRateLimiter(RateLimitConfig.POLICIES.READ_STANDARD);

router.post(
  '/register/options',
  requireJsonContentType,
  AuthGuard.requireAuth,
  registerLimiter,
  ValidateRequest.body(PasskeyRegisterOptionsSchema),
  PasskeyController.registerOptions
);
router.post(
  '/register/verify',
  requireJsonContentType,
  AuthGuard.requireAuth,
  registerLimiter,
  ValidateRequest.body(PasskeyRegisterVerifySchema),
  PasskeyController.registerVerify
);

router.post(
  '/login/options',
  requireJsonContentType,
  loginOptionsLimiter,
  ValidateRequest.body(PasskeyLoginOptionsSchema),
  PasskeyController.loginOptions
);
router.post(
  '/login/verify',
  requireJsonContentType,
  loginVerifyLimiter,
  ValidateRequest.body(PasskeyLoginVerifySchema),
  PasskeyController.loginVerify
);

router.post('/reauth/options', requireJsonContentType, AuthGuard.requireAuth, reauthLimiter, PasskeyController.reauthPasskeyOptions);
router.post(
  '/reauth/verify',
  requireJsonContentType,
  AuthGuard.requireAuth,
  reauthLimiter,
  ValidateRequest.body(PasskeyReauthVerifySchema),
  PasskeyController.reauthPasskeyVerify
);

router.get('/', AuthGuard.requireAuth, readLimiter, PasskeyController.list);
router.patch(
  '/:id',
  requireJsonContentType,
  AuthGuard.requireAuth,
  registerLimiter,
  ValidateRequest.params(PasskeyIdParamSchema),
  ValidateRequest.body(PasskeyRenameSchema),
  PasskeyController.rename
);
router.delete(
  '/:id',
  AuthGuard.requireAuth,
  registerLimiter,
  ValidateRequest.params(PasskeyIdParamSchema),
  PasskeyController.remove
);

export default router;
