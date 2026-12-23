import { Request, Response, NextFunction } from 'express';
import { SECURITY_ERROR_CODES } from '@oomfy/shared';
import { RateLimitConfig, RateLimitPolicy } from '../config/RateLimitConfig.js';
import { ClientInfoParser } from '../infrastructure/adapters/ClientInfoParser.js';
import { RedisRateLimitStore } from '../infrastructure/cache/RedisRateLimitStore.js';
import { RateLimitService } from '../services/security/RateLimitService.js';

export interface RateLimiterOptions extends RateLimitPolicy {
  resolvePolicy?: (req: Request) => RateLimitPolicy;
}

function sendRateLimitResponse(res: Response, retryAfterSec: number, limit: number, message?: string): void {
  res.setHeader('Retry-After', String(retryAfterSec));
  res.setHeader('X-RateLimit-Limit', String(limit));
  res.setHeader('X-RateLimit-Remaining', '0');
  res.status(429).json({
    success: false,
    statusCode: 429,
    code: SECURITY_ERROR_CODES.RATE_LIMIT_EXCEEDED,
    message: message || 'Demasiadas peticiones. Intenta de nuevo en unos minutos.',
  });
}

export function createRateLimiter(options: RateLimiterOptions) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const policy = options.resolvePolicy ? options.resolvePolicy(req) : options;
    if (!RateLimitConfig.isAntiAbuseEnforced(policy.enforceInTest)) {
      return next();
    }

    const ip = ClientInfoParser.extractClientIp(req);
    const keyBy = policy.keyBy || 'ip';

    // Sync fast-path preserves synchronous caller behavior when Redis is absent and no DB lookup is needed.
    if (!RedisRateLimitStore.isAvailable() && !policy.applyNewAccountMultiplier && keyBy === 'ip') {
      const result = RedisRateLimitStore.consumeSync(`rl:${policy.prefix}:ip:${ip}`, policy.max, policy.windowMs);
      if (!result.allowed) {
        return sendRateLimitResponse(res, result.retryAfterSec, result.limit, policy.message);
      }
      res.setHeader('X-RateLimit-Limit', String(result.limit));
      res.setHeader('X-RateLimit-Remaining', String(result.remaining));
      return next();
    }

    const user = req.user?.id ? { id: req.user.id, role: req.user.role } : undefined;
    void RateLimitService.check(policy, ip, user)
      .then((result) => {
        if (!result.allowed) {
          sendRateLimitResponse(res, result.retryAfterSec, result.limit, policy.message);
          return;
        }
        res.setHeader('X-RateLimit-Limit', String(result.limit));
        res.setHeader('X-RateLimit-Remaining', String(result.remaining));
        next();
      })
      .catch(() => next());
  };
}
