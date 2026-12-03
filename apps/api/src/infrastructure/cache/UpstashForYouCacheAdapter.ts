import { Redis } from '@upstash/redis';
import { ForYouCachePort, RankedEntry } from './ForYouCachePort.js';

const FY_FEED_TTL_SEC = 720;
const SEEN_TTL_SEC = 604_800;
const TRENDING_TTL_SEC = 300;
const MAX_FEED_ITEMS = 200;
const MAX_SEEN_ITEMS = 2000;
const MAX_TRENDING_GLOBAL = 200;
const MAX_TRENDING_TOPIC = 100;
const REDIS_OP_TIMEOUT_MS = 1500;

export class UpstashForYouCacheAdapter implements ForYouCachePort {
  constructor(private readonly readClient: Redis, private readonly writeClient: Redis) {}

  private async safeExec<T>(op: string, fn: () => Promise<T>, fallback: T): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Redis timeout')), REDIS_OP_TIMEOUT_MS);
      });
      return await Promise.race([fn(), timeout]);
    } catch (err: any) {
      console.warn(JSON.stringify({ level: 'warn', event: 'for_you_cache_fallback', op, reason: err?.message || 'unknown' }));
      return fallback;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async saveZSet(key: string, entries: RankedEntry[], maxItems: number, ttlSec: number): Promise<void> {
    if (entries.length === 0) return;
    const [first, ...rest] = entries.slice(0, maxItems);
    const p = this.writeClient.pipeline();
    p.del(key);
    p.zadd(key, { score: first.score, member: first.id }, ...rest.map((e) => ({ score: e.score, member: e.id })));
    p.expire(key, ttlSec);
    await p.exec();
  }

  public getFeedSlice = (userId: string, offset: number, limit: number) =>
    this.safeExec('getFeedSlice', async () => {
      const key = `fy_feed:${userId}`;
      const p = this.readClient.pipeline();
      p.zrange<string[]>(key, offset, offset + limit - 1, { rev: true });
      p.zcard(key);
      const [ids, total] = (await p.exec()) as [string[], number];
      return Array.isArray(ids) && total > 0 ? { ids: ids.map(String), total: Number(total) || 0 } : null;
    }, null);

  public saveFeed = (userId: string, entries: RankedEntry[]) =>
    this.safeExec('saveFeed', () => this.saveZSet(`fy_feed:${userId}`, entries, MAX_FEED_ITEMS, FY_FEED_TTL_SEC), undefined);

  public invalidateFeed = (userId: string) =>
    this.safeExec('invalidateFeed', async () => { await this.writeClient.del(`fy_feed:${userId}`); }, undefined);

  public getSeenIds = (userId: string, candidateIds: string[]) =>
    candidateIds.length === 0
      ? Promise.resolve(new Set<string>())
      : this.safeExec('getSeenIds', async () => {
          const scores = await this.readClient.zmscore(`seen:${userId}`, candidateIds);
          const seen = new Set<string>();
          (scores || []).forEach((s, i) => { if (s !== null && s !== undefined) seen.add(candidateIds[i]); });
          return seen;
        }, new Set<string>());

  public async markSeen(userId: string, postIds: string[]): Promise<void> {
    const unique = Array.from(new Set(postIds.filter(Boolean)));
    if (unique.length === 0) return;
    await this.safeExec('markSeen', async () => {
      const key = `seen:${userId}`;
      const now = Date.now();
      const [first, ...rest] = unique;
      const p = this.writeClient.pipeline();
      p.zadd(key, { score: now, member: first }, ...rest.map((id) => ({ score: now, member: id })));
      p.zremrangebyrank(key, 0, -(MAX_SEEN_ITEMS + 1));
      p.expire(key, SEEN_TTL_SEC);
      await p.exec();
    }, undefined);
  }

  public getTrendingGlobal = (limit: number) =>
    this.safeExec('getTrendingGlobal', async () => {
      const ids = await this.readClient.zrange<string[]>('trending:global', 0, Math.max(0, limit - 1), { rev: true });
      return Array.isArray(ids) && ids.length > 0 ? ids.map(String) : null;
    }, null);

  public saveTrendingGlobal = (entries: RankedEntry[]) =>
    this.safeExec('saveTrendingGlobal', () => this.saveZSet('trending:global', entries, MAX_TRENDING_GLOBAL, TRENDING_TTL_SEC), undefined);

  public getTrendingByTopics = (slugs: string[], perTopicLimit: number) =>
    slugs.length === 0
      ? Promise.resolve(new Map<string, string[]>())
      : this.safeExec('getTrendingByTopics', async () => {
          const p = this.readClient.pipeline();
          for (const slug of slugs) p.zrange<string[]>(`trending:topic:${slug}`, 0, Math.max(0, perTopicLimit - 1), { rev: true });
          const results = (await p.exec()) as Array<string[] | null>;
          const map = new Map<string, string[]>();
          slugs.forEach((slug, idx) => { const list = results?.[idx]; if (Array.isArray(list) && list.length > 0) map.set(slug, list.map(String)); });
          return map;
        }, new Map<string, string[]>());

  public saveTrendingTopic = (slug: string, entries: RankedEntry[]) =>
    this.safeExec('saveTrendingTopic', () => this.saveZSet(`trending:topic:${slug}`, entries, MAX_TRENDING_TOPIC, TRENDING_TTL_SEC), undefined);

  public purgeUser = (userId: string) =>
    this.safeExec('purgeUser', async () => { await this.writeClient.del(`fy_feed:${userId}`, `seen:${userId}`); }, undefined);
}
