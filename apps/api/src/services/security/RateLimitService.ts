import { RateLimitPolicy, RateLimitConfig } from '../../config/RateLimitConfig.js';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { RateLimitResult, RedisRateLimitStore } from '../../infrastructure/cache/RedisRateLimitStore.js';
import { AccountAgeService } from './AccountAgeService.js';

const STRIKE_WINDOW_MS = 15 * 60_000;
const STRIKE_THRESHOLD = 2;

export class RateLimitService {
  private static async recordUserStrike(userId: string, prefix: string): Promise<void> {
    const res = await RedisRateLimitStore.consume(`rl_strikes:${userId}`, STRIKE_THRESHOLD - 1, STRIKE_WINDOW_MS);
    if (!res.allowed) {
      BackgroundTaskDispatcher.dispatch(`trust-rl-${userId}-${Date.now()}`, async () => {
        const { TrustScoreService } = await import('./TrustScoreService.js');
        await TrustScoreService.recordRateLimitViolation(userId, prefix);
      });
    }
  }

  public static async computeEffectiveLimit(policy: RateLimitPolicy, user?: { id: string; role?: string }): Promise<number> {
    if (!policy.applyNewAccountMultiplier || !user?.id || user.role === 'admin') return policy.max;
    const isNew = await AccountAgeService.isNewAccount(user.id, user.role);
    if (!isNew) return policy.max;
    return Math.max(1, Math.floor(policy.max * RateLimitConfig.NEW_ACCOUNT_MULTIPLIER));
  }

  public static async check(
    policy: RateLimitPolicy,
    ip: string,
    user?: { id: string; role?: string }
  ): Promise<RateLimitResult> {
    const effectiveLimit = await this.computeEffectiveLimit(policy, user);
    const keyBy = policy.keyBy || 'ip';
    const checks: Array<{ key: string; limit: number }> = [];

    if (keyBy === 'ip') {
      checks.push({ key: `rl:${policy.prefix}:ip:${ip}`, limit: policy.max });
    } else if (keyBy === 'user') {
      const target = user?.id ? `u:${user.id}` : `ip:${ip}`;
      checks.push({ key: `rl:${policy.prefix}:${target}`, limit: effectiveLimit });
    } else if (keyBy === 'user-or-ip') {
      if (user?.id) checks.push({ key: `rl:${policy.prefix}:u:${user.id}`, limit: effectiveLimit });
      else checks.push({ key: `rl:${policy.prefix}:ip:${ip}`, limit: policy.max });
    } else {
      checks.push({ key: `rl:${policy.prefix}:ip:${ip}`, limit: policy.max });
      if (user?.id) checks.push({ key: `rl:${policy.prefix}:u:${user.id}`, limit: effectiveLimit });
    }

    let lastResult: RateLimitResult = {
      allowed: true,
      count: 0,
      limit: effectiveLimit,
      retryAfterSec: 0,
      remaining: effectiveLimit,
      backend: 'memory',
    };

    for (const c of checks) {
      const res = await RedisRateLimitStore.consume(c.key, c.limit, policy.windowMs);
      if (!res.allowed) {
        if (user?.id && user.role !== 'admin') {
          this.recordUserStrike(user.id, policy.prefix).catch(() => {});
        }
        return res;
      }
      lastResult = res;
    }

    return lastResult;
  }
}
