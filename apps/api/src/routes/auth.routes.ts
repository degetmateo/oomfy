import { Router } from 'express';
import { AuthController } from '../controllers/AuthController.js';
import { PasskeyController } from '../controllers/PasskeyController.js';
import { AuthGuard } from '../middlewares/AuthGuard.js';
import { ValidateRequest } from '../middlewares/ValidateRequest.js';
import { createRateLimiter } from '../middlewares/RateLimiter.js';
import { HoneypotGuard } from '../middlewares/HoneypotGuard.js';
import { TurnstileGuard } from '../middlewares/TurnstileGuard.js';
import { RateLimitConfig } from '../config/RateLimitConfig.js';
import {
  SignupSchema,
  SigninSchema,
  VerifyAccountSchema,
  ForgotPasswordSchema,
  ResetPasswordSchema,
  ForgotUsernameSchema,
  PasswordReauthSchema,
} from '@oomfy/shared';
import passkeyRoutes from './passkey.routes.js';

const router = Router();
const strictLimiter = createRateLimiter(RateLimitConfig.POLICIES.AUTH_CRITICAL);
const verifyLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20, prefix: 'auth-verify', keyBy: 'ip' });
const recoveryLimiter = createRateLimiter(RateLimitConfig.POLICIES.AUTH_RECOVERY);
const reauthLimiter = createRateLimiter(RateLimitConfig.POLICIES.AUTH_REAUTH);
const refreshLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 300, prefix: 'auth-refresh', keyBy: 'ip' });

router.get('/signup-config', AuthController.signupConfig);
router.post('/signup', strictLimiter, HoneypotGuard.rejectIfTriggered, TurnstileGuard.requireTurnstile({ mode: 'always' }), ValidateRequest.body(SignupSchema), AuthController.signup);
router.post('/verify', verifyLimiter, ValidateRequest.body(VerifyAccountSchema), AuthController.verify);
router.post('/signin', strictLimiter, TurnstileGuard.requireTurnstile({ mode: 'after_failures', failureThreshold: 2 }), ValidateRequest.body(SigninSchema), AuthController.signin);
router.post('/refresh', refreshLimiter, AuthController.refreshToken);
router.post('/refresh-token', refreshLimiter, AuthController.refreshToken);
router.post('/forgot-password', recoveryLimiter, TurnstileGuard.requireTurnstile({ mode: 'always' }), ValidateRequest.body(ForgotPasswordSchema), AuthController.forgotPassword);
router.post('/reset-password', strictLimiter, TurnstileGuard.requireTurnstile({ mode: 'always' }), ValidateRequest.body(ResetPasswordSchema), AuthController.resetPassword);
router.post('/forgot-username', recoveryLimiter, ValidateRequest.body(ForgotUsernameSchema), AuthController.forgotUsername);
router.post('/logout', AuthController.logout);
router.post('/reauth', AuthGuard.requireAuth, reauthLimiter, ValidateRequest.body(PasswordReauthSchema), PasskeyController.reauthPassword);
router.use('/passkeys', passkeyRoutes);

export default router;
