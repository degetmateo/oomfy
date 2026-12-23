import crypto from 'crypto';
import type { Redis } from '@upstash/redis';
import { RedisRateLimitStore } from '../../infrastructure/cache/RedisRateLimitStore.js';
import { UpstashRedisFactory } from '../../infrastructure/cache/UpstashRedisFactory.js';
import { TrustScoreService } from './TrustScoreService.js';

const VELOCITY_WINDOW_MS = 10_000;
const VELOCITY_THRESHOLDS = { like: 15, follow: 10 } as const;
const VELOCITY_PENALTY_COOLDOWN_MS = 60_000;
const DUPLICATE_TTL_SEC = 300;
const DUPLICATE_MIN_LENGTH = 6;

const memoryHashes = new Map<string, number>();

export class BehaviorDetectionService {
  private static redisClient: Redis | null | undefined = undefined;

  public static setClientForTests(client: Redis | null | undefined): void {
    this.redisClient = client;
  }

  public static clearMemoryForTests(): void {
    memoryHashes.clear();
  }

  private static getClient(): Redis | null {
    if (this.redisClient !== undefined) return this.redisClient;
    if (!UpstashRedisFactory.isConfigured()) {
      this.redisClient = null;
      return null;
    }
    this.redisClient = UpstashRedisFactory.createClients()?.writeClient ?? null;
    return this.redisClient;
  }

  public static normalizeText(content: string): string {
    return content.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  public static async checkVelocity(userId: string, action: 'like' | 'follow'): Promise<boolean> {
    const threshold = VELOCITY_THRESHOLDS[action];
    const res = await RedisRateLimitStore.consume(`vel:${action}:${userId}`, threshold, VELOCITY_WINDOW_MS);
    if (res.allowed) return false;

    const cooldown = await RedisRateLimitStore.consume(`vel_pen:${action}:${userId}`, 1, VELOCITY_PENALTY_COOLDOWN_MS);
    if (cooldown.allowed) {
      await TrustScoreService.recordVelocityViolation(userId, action, res.count).catch(() => {});
    }
    return true;
  }

  public static async checkRepetitiveContent(userId: string, content?: string | null): Promise<boolean> {
    if (!content) return false;
    const normalized = this.normalizeText(content);
    if (normalized.length < DUPLICATE_MIN_LENGTH) return false;

    const hash = crypto.createHash('sha256').update(normalized).digest('hex');
    const key = `dup_txt:${userId}:${hash}`;
    const client = this.getClient();
    let isDuplicate = false;

    if (client) {
      try {
        const result = await client.set(key, '1', { nx: true, ex: DUPLICATE_TTL_SEC });
        isDuplicate = result === null;
      } catch {
        isDuplicate = this.checkMemoryHash(key);
      }
    } else {
      isDuplicate = this.checkMemoryHash(key);
    }

    if (isDuplicate) {
      await TrustScoreService.recordRepetitiveContent(userId, hash.slice(0, 12)).catch(() => {});
    }
    return isDuplicate;
  }

  private static checkMemoryHash(key: string): boolean {
    const now = Date.now();
    const expiresAt = memoryHashes.get(key);
    if (expiresAt && expiresAt > now) return true;
    memoryHashes.set(key, now + DUPLICATE_TTL_SEC * 1000);
    return false;
  }
}
