import crypto from 'crypto';
import type { Redis } from '@upstash/redis';
import { UpstashRedisFactory } from './UpstashRedisFactory.js';

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  limit: number;
  retryAfterSec: number;
  remaining: number;
  backend: 'redis' | 'memory' | 'fail-open';
}

const REDIS_TIMEOUT_MS = 1500;
const memoryWindows = new Map<string, number[]>();

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [k, stamps] of memoryWindows.entries()) {
    if (stamps.length === 0 || stamps[stamps.length - 1] < now - 3_600_000) memoryWindows.delete(k);
  }
}, 60_000);
cleanupTimer.unref?.();

function parseOldestScore(entry: unknown, fallbackNow: number, windowMs: number): number {
  if (Array.isArray(entry) && entry.length >= 2) {
    const score = Number(entry[1]);
    if (Number.isFinite(score)) return score;
  } else if (entry && typeof entry === 'object' && 'score' in entry) {
    const score = Number((entry as { score: unknown }).score);
    if (Number.isFinite(score)) return score;
  }
  return fallbackNow - windowMs + 1000;
}

export class RedisRateLimitStore {
  private static writeClient: Redis | null | undefined = undefined;

  public static setClientForTests(client: Redis | null | undefined): void {
    this.writeClient = client;
  }

  public static clearMemoryForTests(): void {
    memoryWindows.clear();
  }

  private static getClient(): Redis | null {
    if (this.writeClient !== undefined) return this.writeClient;
    if (!UpstashRedisFactory.isConfigured()) {
      this.writeClient = null;
      return null;
    }
    this.writeClient = UpstashRedisFactory.createClients()?.writeClient ?? null;
    return this.writeClient;
  }

  public static isAvailable(): boolean {
    return this.getClient() !== null;
  }

  public static consumeSync(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitResult {
    const cutoff = now - windowMs;
    const prev = memoryWindows.get(key) || [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length >= limit) {
      memoryWindows.set(key, active);
      const retryAfterSec = Math.max(1, Math.ceil((active[0] + windowMs - now) / 1000));
      return { allowed: false, count: active.length + 1, limit, retryAfterSec, remaining: 0, backend: 'memory' };
    }
    active.push(now);
    memoryWindows.set(key, active);
    return { allowed: true, count: active.length, limit, retryAfterSec: 0, remaining: Math.max(0, limit - active.length), backend: 'memory' };
  }

  public static async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const client = this.getClient();
    const now = Date.now();
    if (!client) return this.consumeSync(key, limit, windowMs, now);

    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const member = `${now}-${crypto.randomBytes(4).toString('hex')}`;
      const execPromise = (async () => {
        const pipe = client.pipeline();
        pipe.zremrangebyscore(key, 0, now - windowMs);
        pipe.zadd(key, { score: now, member });
        pipe.zcard(key);
        pipe.pexpire(key, windowMs);
        pipe.zrange(key, 0, 0, { withScores: true });
        return (await pipe.exec()) as [number, number, number, number, unknown[]];
      })();
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Redis rate limit timeout')), REDIS_TIMEOUT_MS);
      });
      const results = await Promise.race([execPromise, timeoutPromise]);
      const count = Number(results?.[2] ?? 1);
      if (count > limit) {
        const oldestMs = parseOldestScore(results?.[4], now, windowMs);
        const retryAfterSec = Math.max(1, Math.ceil((oldestMs + windowMs - now) / 1000));
        return { allowed: false, count, limit, retryAfterSec, remaining: 0, backend: 'redis' };
      }
      return { allowed: true, count, limit, retryAfterSec: 0, remaining: Math.max(0, limit - count), backend: 'redis' };
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : 'unknown';
      console.warn(JSON.stringify({ level: 'warn', event: 'rate_limit_redis_fallback', key, reason }));
      try {
        return this.consumeSync(key, limit, windowMs, now);
      } catch {
        return { allowed: true, count: 0, limit, retryAfterSec: 0, remaining: limit, backend: 'fail-open' };
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
