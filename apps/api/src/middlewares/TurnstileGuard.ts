import { Request, Response, NextFunction } from 'express';
import { SECURITY_ERROR_CODES } from '@oomfy/shared';
import { Environment } from '../config/Environment.js';
import { RateLimitConfig } from '../config/RateLimitConfig.js';
import { ClientInfoParser } from '../infrastructure/adapters/ClientInfoParser.js';
import { SigninAttemptTracker } from '../services/security/SigninAttemptTracker.js';
import { TurnstileService } from '../services/security/TurnstileService.js';
import { TrustScoreService } from '../services/security/TrustScoreService.js';

export interface RequireTurnstileOptions {
  mode: 'always' | 'after_failures';
  failureThreshold?: number;
  enforceInTest?: boolean;
}

export class TurnstileGuard {
  public static extractToken(req: Request): string {
    const header = req.headers?.['x-turnstile-token'];
    if (typeof header === 'string' && header.trim()) return header.trim();
    if (Array.isArray(header) && typeof header[0] === 'string' && header[0].trim()) return header[0].trim();
    const body = req.body as Record<string, unknown> | undefined;
    if (body && typeof body['cf-turnstile-response'] === 'string' && body['cf-turnstile-response'].trim()) {
      return body['cf-turnstile-response'].trim();
    }
    if (body && typeof body.turnstile_token === 'string' && body.turnstile_token.trim()) {
      return body.turnstile_token.trim();
    }
    return '';
  }

  private static shouldSkip(enforceInTest?: boolean): boolean {
    if (!RateLimitConfig.isAntiAbuseEnforced(enforceInTest)) return true;
    if (!Environment.TURNSTILE_ENABLED) return true;
    if (!Environment.TURNSTILE_SECRET_KEY && !Environment.isProduction() && !enforceInTest) return true;
    return false;
  }

  public static requireTurnstile(options: RequireTurnstileOptions) {
    return (req: Request, res: Response, next: NextFunction): void => {
      if (this.shouldSkip(options.enforceInTest)) return next();

      void (async () => {
        const ip = ClientInfoParser.extractClientIp(req);
        const token = this.extractToken(req);

        if (options.mode === 'after_failures') {
          const threshold = options.failureThreshold ?? 2;
          const identifier = typeof req.body?.username === 'string' ? req.body.username : '';
          const failures = await SigninAttemptTracker.getFailureCount(ip, identifier);
          if (failures < threshold && !token) {
            return next();
          }
          if (!token) {
            res.status(403).json({
              success: false,
              statusCode: 403,
              code: SECURITY_ERROR_CODES.REQUIRE_TURNSTILE,
              message: 'Completa la verificación humana para continuar.',
            });
            return;
          }
        } else if (!token) {
          res.status(403).json({
            success: false,
            statusCode: 403,
            code: SECURITY_ERROR_CODES.REQUIRE_TURNSTILE,
            message: 'Completa la verificación humana para continuar.',
          });
          return;
        }

        const result = await TurnstileService.verifyToken(token, ip);
        if (!result.success) {
          res.status(403).json({
            success: false,
            statusCode: 403,
            code: SECURITY_ERROR_CODES.TURNSTILE_FAILED,
            message: 'La verificación humana falló o expiró. Inténtalo de nuevo.',
          });
          return;
        }
        next();
      })().catch(() => next());
    };
  }

  public static requireStepUpIfFlagged(enforceInTest?: boolean) {
    return (req: Request, res: Response, next: NextFunction): void => {
      if (!RateLimitConfig.isAntiAbuseEnforced(enforceInTest)) return next();
      if (!req.user?.id || req.user.role === 'admin') return next();

      void (async () => {
        const profile = await TrustScoreService.getTrustProfile(req.user!.id);
        if (!profile.requires_step_up) return next();

        const token = this.extractToken(req);
        if (!token) {
          res.status(403).json({
            success: false,
            statusCode: 403,
            code: SECURITY_ERROR_CODES.REQUIRE_TURNSTILE,
            message: 'Por seguridad, completa la verificación humana para continuar.',
          });
          return;
        }

        const ip = ClientInfoParser.extractClientIp(req);
        const verify = await TurnstileService.verifyToken(token, ip);
        if (!verify.success) {
          res.status(403).json({
            success: false,
            statusCode: 403,
            code: SECURITY_ERROR_CODES.REQUIRE_TURNSTILE,
            message: 'La verificación humana falló o expiró. Inténtalo de nuevo.',
          });
          return;
        }

        await TrustScoreService.resolveStepUpChallenge(req.user!.id);
        next();
      })().catch(() => next());
    };
  }
}
