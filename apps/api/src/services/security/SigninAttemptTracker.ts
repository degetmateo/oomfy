import type { Redis } from '@upstash/redis';
import { UpstashRedisFactory } from '../../infrastructure/cache/UpstashRedisFactory.js';

const WINDOW_SEC = 15 * 60;
const WINDOW_MS = WINDOW_SEC * 1000;
const memoryFailures = new Map<string, { count: number; expiresAt: number }>();

function makeKey(ip: string, identifier?: string): string {
  const cleanId = (identifier || '').trim().toLowerCase() || '_';
  return `signin_fail:${ip}:${cleanId}`;
}

export class SigninAttemptTracker {
  private static client: Redis | null | undefined = undefined;

  public static setClientForTests(client: Redis | null | undefined): void {
    this.client = client;
  }

  public static clearMemoryForTests(): void {
    memoryFailures.clear();
  }

  private static getClient(): Redis | null {
    if (this.client !== undefined) return this.client;
    if (!UpstashRedisFactory.isConfigured()) {
      this.client = null;
      return null;
    }
    this.client = UpstashRedisFactory.createClients()?.writeClient ?? null;
    return this.client;
  }

  public static async getFailureCount(ip: string, identifier?: string): Promise<number> {
    const key = makeKey(ip, identifier);
    const client = this.getClient();
    if (client) {
      try {
        const raw = await client.get<string | number>(key);
        return Math.max(0, Number(raw) || 0);
      } catch {}
    }
    const entry = memoryFailures.get(key);
    if (!entry || entry.expiresAt <= Date.now()) {
      memoryFailures.delete(key);
      return 0;
    }
    return entry.count;
  }

  public static async recordFailure(ip: string, identifier?: string): Promise<number> {
    const key = makeKey(ip, identifier);
    const client = this.getClient();
    if (client) {
      try {
        const count = await client.incr(key);
        if (count === 1) await client.expire(key, WINDOW_SEC);
        return Number(count) || 1;
      } catch {}
    }
    const now = Date.now();
    const prev = memoryFailures.get(key);
    const nextCount = prev && prev.expiresAt > now ? prev.count + 1 : 1;
    memoryFailures.set(key, { count: nextCount, expiresAt: now + WINDOW_MS });
    return nextCount;
  }

  public static async clearFailures(ip: string, identifier?: string): Promise<void> {
    const key = makeKey(ip, identifier);
    memoryFailures.delete(key);
    const client = this.getClient();
    if (client) {
      try { await client.del(key); } catch {}
    }
  }
}
