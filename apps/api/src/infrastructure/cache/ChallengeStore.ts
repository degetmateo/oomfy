import type { Redis } from '@upstash/redis';
import { UpstashRedisFactory } from './UpstashRedisFactory.js';

export interface StoredChallenge {
  challenge: string;
  type: 'registration' | 'authentication' | 'reauth';
  userId?: string;
  sessionId?: string;
  expectedUserVerification: 'preferred' | 'required' | 'discouraged';
  createdAt: number;
}

const KEY_PREFIX = 'webauthn:challenge:';
const DEFAULT_TTL_SECONDS = 300;
const MAX_MEMORY_CHALLENGES = 10_000;
const memoryChallenges = new Map<string, { value: string; expiresAt: number }>();

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [k, entry] of memoryChallenges.entries()) {
    if (entry.expiresAt <= now) memoryChallenges.delete(k);
  }
}, 60_000);
cleanupTimer.unref?.();

function parseStoredChallenge(raw: unknown): StoredChallenge | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredChallenge>;
    if (typeof parsed.challenge !== 'string' || !parsed.challenge) return null;
    if (!parsed.type || !parsed.expectedUserVerification) return null;
    return parsed as StoredChallenge;
  } catch {
    return null;
  }
}

export class ChallengeStore {
  private static writeClient: Redis | null | undefined = undefined;

  public static setClientForTests(client: Redis | null | undefined): void {
    this.writeClient = client;
  }

  public static clearMemoryForTests(): void {
    memoryChallenges.clear();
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

  private static buildKey(id: string): string {
    return `${KEY_PREFIX}${id}`;
  }

  public static async save(id: string, payload: StoredChallenge, ttlSeconds = DEFAULT_TTL_SECONDS): Promise<void> {
    const key = this.buildKey(id);
    const serialized = JSON.stringify(payload);
    const client = this.getClient();

    if (client) {
      try {
        await client.set(key, serialized, { ex: ttlSeconds });
        return;
      } catch (err: unknown) {
        const reason = err instanceof Error ? err.message : 'unknown';
        console.warn(JSON.stringify({ level: 'warn', event: 'webauthn_challenge_save_fallback', reason }));
      }
    }

    const now = Date.now();
    if (memoryChallenges.size >= MAX_MEMORY_CHALLENGES) {
      for (const [k, entry] of memoryChallenges.entries()) {
        if (entry.expiresAt <= now) memoryChallenges.delete(k);
      }
      if (memoryChallenges.size >= MAX_MEMORY_CHALLENGES) {
        const oldestKey = memoryChallenges.keys().next().value;
        if (oldestKey !== undefined) memoryChallenges.delete(oldestKey);
      }
    }

    memoryChallenges.set(key, {
      value: serialized,
      expiresAt: now + ttlSeconds * 1000,
    });
  }

  public static async consume(id: string): Promise<StoredChallenge | null> {
    const key = this.buildKey(id);
    const client = this.getClient();

    if (client) {
      try {
        const maybeGetDel = (client as unknown as { getdel?: (k: string) => Promise<string | null> }).getdel;
        let raw: string | null = null;
        if (typeof maybeGetDel === 'function') {
          raw = await maybeGetDel.call(client, key);
        } else {
          const tx = client.multi();
          tx.get(key);
          tx.del(key);
          const results = (await tx.exec()) as [string | null, number];
          raw = results?.[0] ?? null;
        }
        return parseStoredChallenge(raw);
      } catch (err: unknown) {
        const reason = err instanceof Error ? err.message : 'unknown';
        console.warn(JSON.stringify({ level: 'warn', event: 'webauthn_challenge_consume_fallback', reason }));
      }
    }

    const entry = memoryChallenges.get(key);
    memoryChallenges.delete(key);
    if (!entry || entry.expiresAt <= Date.now()) {
      return null;
    }
    return parseStoredChallenge(entry.value);
  }
}
