import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { Server } from '../src/Server.js';
import { BackgroundTaskDispatcher } from '../src/infrastructure/async/BackgroundTaskDispatcher.js';
import { ForYouCachePort, RankedEntry } from '../src/infrastructure/cache/ForYouCachePort.js';
import { ForYouCacheRegistry } from '../src/infrastructure/cache/ForYouCacheRegistry.js';
import { ForYouMigrationService } from '../src/infrastructure/database/mongo/ForYouMigrationService.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { MongoAffinityRepository } from '../src/infrastructure/repositories/mongo/MongoAffinityRepository.js';
import { MongoBlockRepository } from '../src/infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoIdHelper } from '../src/infrastructure/repositories/mongo/MongoIdHelper.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';

class InMemoryForYouCache implements ForYouCachePort {
  public feeds = new Map<string, RankedEntry[]>();
  public seen = new Map<string, Set<string>>();
  public globalTrending: RankedEntry[] | null = null;
  public topicTrending = new Map<string, RankedEntry[]>();

  async getFeedSlice(userId: string, offset: number, limit: number) {
    const list = this.feeds.get(userId);
    if (!list || list.length === 0) return null;
    return { ids: list.slice(offset, offset + limit).map((e) => e.id), total: list.length };
  }
  async saveFeed(userId: string, entries: RankedEntry[]) { this.feeds.set(userId, entries.slice(0, 200)); }
  async invalidateFeed(userId: string) { this.feeds.delete(userId); }
  async getSeenIds(userId: string, candidateIds: string[]) {
    const s = this.seen.get(userId) || new Set<string>();
    return new Set(candidateIds.filter((id) => s.has(id)));
  }
  async markSeen(userId: string, postIds: string[]) {
    const s = this.seen.get(userId) || new Set<string>();
    postIds.forEach((id) => s.add(id));
    this.seen.set(userId, s);
  }
  async getTrendingGlobal(limit: number) { return this.globalTrending ? this.globalTrending.slice(0, limit).map((e) => e.id) : null; }
  async saveTrendingGlobal(entries: RankedEntry[]) { this.globalTrending = entries.slice(0, 200); }
  async getTrendingByTopics(slugs: string[], perTopicLimit: number) {
    const m = new Map<string, string[]>();
    slugs.forEach((s) => { const e = this.topicTrending.get(s); if (e) m.set(s, e.slice(0, perTopicLimit).map((x) => x.id)); });
    return m;
  }
  async saveTrendingTopic(slug: string, entries: RankedEntry[]) { this.topicTrending.set(slug, entries.slice(0, 100)); }
  async purgeUser(userId: string) { this.feeds.delete(userId); this.seen.delete(userId); }
}

describe('ForYou Timeline Integration & Redis Cache', () => {
  const server = new Server(5022);
  const viewer = { id: uuidv7(), username: `fy_viewer_${Date.now()}`, email: 'fyv@test.com', role: 'member' as const };
  const creator = { id: uuidv7(), username: `fy_creator_${Date.now()}`, email: 'fyc@test.com', role: 'member' as const };
  const blocked = { id: uuidv7(), username: `fy_blocked_${Date.now()}`, email: 'fyb@test.com', role: 'member' as const };
  const viewerToken = TokenService.generateAccessToken(viewer);
  const creatorToken = TokenService.generateAccessToken(creator);
  const blockedToken = TokenService.generateAccessToken(blocked);
  const fakeCache = new InMemoryForYouCache();
  let gamingPubId = '';
  let retroPubId = '';
  let blockedPubId = '';
  let ownPubId = '';

  beforeAll(async () => {
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (p) => p);
    ForYouCacheRegistry.setAdapter(fakeCache);
    const db = await MongoDatabase.connect();
    await ForYouMigrationService.ensureIndexes(db, async (col, spec, opts) => { await col.createIndex(spec, opts).catch(() => {}); });
    await ForYouMigrationService.ensureDefaultTopics(db);

    await Promise.all([
      MongoMemberRepository.createOrUpdate({ id: viewer.id, username: viewer.username, name: 'Viewer', role: 'member' }),
      MongoMemberRepository.createOrUpdate({ id: creator.id, username: creator.username, name: 'Creator', role: 'member' }),
      MongoMemberRepository.createOrUpdate({ id: blocked.id, username: blocked.username, name: 'Blocked', role: 'member' }),
    ]);
    await MongoBlockRepository.block(viewer.id, blocked.id);

    const [p1, p2, p3, p4] = await Promise.all([
      request(server.app).post('/publications').set('Authorization', `Bearer ${creatorToken}`).field('content', 'Amo los videojuegos #gaming'),
      request(server.app).post('/publications').set('Authorization', `Bearer ${creatorToken}`).field('content', 'Colección de consolas #retro'),
      request(server.app).post('/publications').set('Authorization', `Bearer ${blockedToken}`).field('content', 'Post bloqueado #gaming'),
      request(server.app).post('/publications').set('Authorization', `Bearer ${viewerToken}`).field('content', 'Mi propio post #gaming'),
    ]);
    gamingPubId = p1.body.data.id;
    retroPubId = p2.body.data.id;
    blockedPubId = p3.body.data.id;
    ownPubId = p4.body.data.id;
  });

  beforeEach(() => {
    fakeCache.feeds.clear();
    fakeCache.seen.clear();
    fakeCache.globalTrending = null;
    fakeCache.topicTrending.clear();
  });

  afterAll(async () => {
    await BackgroundTaskDispatcher.waitForIdle();
    ForYouCacheRegistry.setAdapter(null);
    vi.restoreAllMocks();
    const db = MongoDatabase.getDb();
    const uVars = [viewer.id, creator.id, blocked.id].flatMap((id) => MongoIdHelper.idVariants(id));
    await Promise.all([
      MongoAffinityRepository.deleteByUserId(viewer.id),
      MongoAffinityRepository.deleteByUserId(creator.id),
      db.collection('blocks').deleteMany({ $or: [{ blocker_id: { $in: uVars } }, { blocked_id: { $in: uVars } }] }),
      db.collection('publications').deleteMany({ $or: [{ 'author.id': { $in: uVars } }, { 'author.username': { $in: [viewer.username, creator.username, blocked.username] } }] }),
      MongoMemberRepository.deleteById(viewer.id),
      MongoMemberRepository.deleteById(creator.id),
      MongoMemberRepository.deleteById(blocked.id),
    ]);
    await MongoDatabase.close();
  });

  it('requires authentication on all timelines, serves personalized ranked feed excluding own/blocked posts, and paginates infinitely', async () => {
    const guestForYou = await request(server.app).get('/timeline/for-you?limit=5');
    expect(guestForYou.status).toBe(401);

    const guestGlobal = await request(server.app).get('/timeline/global?limit=5');
    expect(guestGlobal.status).toBe(401);

    await request(server.app)
      .put('/topics/me/interests')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ topic_slugs: ['gaming', 'anime', 'musica'] });

    const page1 = await request(server.app)
      .get('/timeline/for-you?limit=1')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(1);
    const firstIds = page1.body.data.map((p: any) => p.id);
    expect(firstIds).not.toContain(blockedPubId);
    expect(firstIds).not.toContain(ownPubId);
    expect(firstIds[0]).toBe(gamingPubId);
    expect(typeof page1.body.next_cursor).toBe('string');

    // Second page serves from fy_feed cache without duplicates and exposes backfill cursor for infinite scroll
    expect(fakeCache.feeds.has(viewer.id)).toBe(true);
    const page2 = await request(server.app)
      .get(`/timeline/for-you?limit=10&cursor=${encodeURIComponent(page1.body.next_cursor)}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(page2.status).toBe(200);
    const secondIds = page2.body.data.map((p: any) => p.id);
    expect(secondIds).not.toContain(gamingPubId);
    expect(secondIds).not.toContain(blockedPubId);
    expect(secondIds).not.toContain(ownPubId);
    expect(secondIds).toContain(retroPubId);
    expect(typeof page2.body.next_cursor).toBe('string');

    // Mark everything seen and follow backfill cursor -> seamlessly recycles eligible posts without ending scroll
    await fakeCache.markSeen(viewer.id, [gamingPubId, retroPubId]);
    const page3 = await request(server.app)
      .get(`/timeline/for-you?limit=5&cursor=${encodeURIComponent(page2.body.next_cursor)}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(page3.status).toBe(200);
    expect(page3.body.data.length).toBeGreaterThan(0);
    expect(page3.body.data.every((p: any) => p.author?.id !== viewer.id && p.author?.id !== blocked.id)).toBe(true);
    expect(typeof page3.body.next_cursor).toBe('string');
  });

  it('records batch views, marks posts as seen, and updates dwell affinity asynchronously', async () => {
    const viewRes = await request(server.app)
      .post('/timeline/views')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ items: [{ publication_id: retroPubId, dwell_ms: 4200 }] });
    expect(viewRes.status).toBe(202);
    expect(viewRes.body.accepted).toBe(1);
    expect(fakeCache.seen.get(viewer.id)?.has(retroPubId)).toBe(true);

    await BackgroundTaskDispatcher.waitForIdle();
    const authorAff = await MongoAffinityRepository.getAuthorAffinities(viewer.id);
    expect(authorAff.get(creator.id)).toBeGreaterThanOrEqual(0.1);

    // Next fresh generation excludes seen post retroPubId
    fakeCache.feeds.clear();
    const freshRes = await request(server.app)
      .get('/timeline/for-you?limit=20')
      .set('Authorization', `Bearer ${viewerToken}`);
    const ids = freshRes.body.data.map((p: any) => p.id);
    expect(ids).not.toContain(retroPubId);
  });

  it('enforces auth on /timeline/global and /timeline/following', async () => {
    const globalRes = await request(server.app).get('/timeline/global?limit=5').set('Authorization', `Bearer ${viewerToken}`);
    expect(globalRes.status).toBe(200);
    expect(globalRes.body.success).toBe(true);

    const followingUnauth = await request(server.app).get('/timeline/following');
    expect(followingUnauth.status).toBe(401);
  });
});
