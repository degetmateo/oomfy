import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { Server } from '../src/Server.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../src/infrastructure/repositories/mongo/MongoIdHelper.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoBlockRepository } from '../src/infrastructure/repositories/mongo/MongoBlockRepository.js';
import { WeeklyTopPublicationService } from '../src/services/publications/WeeklyTopPublicationService.js';

describe('Weekly Top Publication Highlight Endpoint', () => {
  const server = new Server(5021);
  const viewer = {
    id: '019e7000-0000-7000-8000-000000000101',
    username: 'weekly_viewer_test',
    email: 'weekly-viewer@test.com',
    role: 'member' as const,
  };
  const authorA = {
    id: '019e7000-0000-7000-8000-000000000102',
    username: 'weekly_author_a_test',
    email: 'weekly-a@test.com',
    role: 'member' as const,
  };
  const authorB = {
    id: '019e7000-0000-7000-8000-000000000103',
    username: 'weekly_author_b_test',
    email: 'weekly-b@test.com',
    role: 'member' as const,
  };
  const viewerToken = TokenService.generateAccessToken(viewer);
  const createdPubIds: string[] = [];
  const allUsers = [viewer, authorA, authorB];

  function makePubDoc(opts: {
    id: string;
    author: typeof viewer;
    type?: 'default' | 'quote' | 'reply' | 'shared';
    content: string;
    createdAt: Date;
    likes?: number;
    comments?: number;
    shares?: number;
    quotes?: number;
  }) {
    createdPubIds.push(opts.id);
    return {
      _id: MongoIdHelper.toMongoId(opts.id),
      id: opts.id,
      type: opts.type ?? 'default',
      content: opts.content,
      created_at: opts.createdAt,
      parent_publication_id: null,
      target_publication_id: null,
      root_publication_id: null,
      thread_ids: [],
      author: {
        _id: MongoIdHelper.toMongoId(opts.author.id),
        id: opts.author.id,
        username: opts.author.username,
        name: opts.author.username,
        role: opts.author.role,
        icon_url: null,
        banner_url: null,
        badges: [],
      },
      images: [],
      embeds: [],
      poll: null,
      upvotes_count: opts.likes ?? 0,
      upvote_count: opts.likes ?? 0,
      comments_count: opts.comments ?? 0,
      comment_count: opts.comments ?? 0,
      shares_count: opts.shares ?? 0,
      share_count: opts.shares ?? 0,
      quotes_count: opts.quotes ?? 0,
      quote_count: opts.quotes ?? 0,
      views_count: 0,
    };
  }

  beforeAll(async () => {
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (payload) => payload);
    WeeklyTopPublicationService.clearCache();
    await MongoDatabase.connect();

    for (const u of allUsers) {
      await MongoMemberRepository.createOrUpdate({
        id: u.id,
        username: u.username,
        name: `Test ${u.username}`,
        role: u.role,
      });
    }

    const now = Date.now();
    const recent1 = new Date(now - 2 * 60 * 60 * 1000);
    const recent2 = new Date(now - 4 * 60 * 60 * 1000);
    const recent3 = new Date(now - 6 * 60 * 60 * 1000);
    const oldDate = new Date(now - 10 * 24 * 60 * 60 * 1000);

    // Deliberately use huge counts on test fixtures ONLY if higher than any existing docs in dev DB,
    // or verify relative ordering against known documents using a custom window or isolated counts.
    // Using high synthetic counts ensures deterministic victory even if shared dev DB has posts.
    const docs = [
      // Post A: 50_005 likes -> 50_005 pts
      makePubDoc({
        id: '019e7000-0000-7000-8000-000000000201',
        author: authorA,
        content: 'Post A likes only',
        createdAt: recent1,
        likes: 50_005,
      }),
      // Post B: 20_000 comments -> 60_000 pts
      makePubDoc({
        id: '019e7000-0000-7000-8000-000000000202',
        author: authorA,
        content: 'Post B comments',
        createdAt: recent2,
        comments: 20_000,
      }),
      // Post C: 10_000 shares + 10_000 quotes = 80_000 pts (WINNER)
      makePubDoc({
        id: '019e7000-0000-7000-8000-000000000203',
        author: authorB,
        type: 'quote',
        content: 'Post C shares + quotes',
        createdAt: recent3,
        shares: 10_000,
        quotes: 10_000,
      }),
      // Post D: 10 days old (outside 7d window) with 999_999 likes -> must be excluded
      makePubDoc({
        id: '019e7000-0000-7000-8000-000000000204',
        author: authorA,
        content: 'Post D too old',
        createdAt: oldDate,
        likes: 999_999,
      }),
      // Post E: reply with 999_999 likes -> must be excluded because only default/quote are eligible
      makePubDoc({
        id: '019e7000-0000-7000-8000-000000000205',
        author: authorA,
        type: 'reply',
        content: 'Post E reply excluded',
        createdAt: recent1,
        likes: 999_999,
      }),
    ];

    await MongoDatabase.getDb().collection('publications').insertMany(docs);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    WeeklyTopPublicationService.clearCache();
    const db = MongoDatabase.getDb();
    const userVariants = allUsers.flatMap((u) => MongoIdHelper.idVariants(u.id));
    const pubVariants = createdPubIds.flatMap((id) => MongoIdHelper.idVariants(id));
    await db.collection('blocks').deleteMany({
      $or: [{ blocker_id: { $in: userVariants } }, { blocked_id: { $in: userVariants } }],
    });
    await db.collection('upvotes').deleteMany({
      $or: [{ user_id: { $in: userVariants } }, { publication_id: { $in: pubVariants } }],
    });
    await db.collection('notifications').deleteMany({
      $or: [{ recipient_id: { $in: userVariants } }, { sender_id: { $in: userVariants } }],
    });
    await db.collection('publications').deleteMany({
      $or: [{ _id: { $in: pubVariants } }, { id: { $in: createdPubIds } }, { 'author.id': { $in: userVariants } }],
    });
    await db.collection('members').deleteMany({
      $or: [{ id: { $in: userVariants } }, { username: { $in: allUsers.map((u) => u.username) } }],
    });
    await MongoDatabase.close();
  });

  it('requires authentication on GET /publications/highlights/weekly', async () => {
    const res = await request(server.app).get('/publications/highlights/weekly');
    expect(res.status).toBe(401);
  });

  it('returns the highest-scoring default/quote publication from the last 7 days for any user', async () => {
    const res = await request(server.app)
      .get('/publications/highlights/weekly')
      .set('Authorization', `Bearer ${viewerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toBeTruthy();
    expect(res.body.data.publication.id).toBe('019e7000-0000-7000-8000-000000000203');
    expect(res.body.data.publication.author.username).toBe(authorB.username);
    expect(res.body.data.interaction_score).toBe(80_000);
    expect(res.body.data.breakdown).toEqual({
      likes: 0,
      comments: 0,
      shares: 10_000,
      quotes: 10_000,
      total_interactions: 20_000,
    });
    expect(res.body.data.window_days).toBe(7);
  });

  it('excludes authors in a bidirectional block relation and falls back to next highest publication', async () => {
    await MongoBlockRepository.block(viewer.id, authorB.id);
    WeeklyTopPublicationService.clearCache();

    const res = await request(server.app)
      .get('/publications/highlights/weekly')
      .set('Authorization', `Bearer ${viewerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.publication.id).toBe('019e7000-0000-7000-8000-000000000202');
    expect(res.body.data.interaction_score).toBe(60_000);
    expect(res.body.data.breakdown).toEqual({
      likes: 0,
      comments: 20_000,
      shares: 0,
      quotes: 0,
      total_interactions: 20_000,
    });

    await MongoBlockRepository.unblock(viewer.id, authorB.id);
  });

  it('returns null when no publications with interactions exist in the queried 7-day window', async () => {
    // Future 7-day window where zero publications exist
    const futureNow = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const result = await WeeklyTopPublicationService.getWeeklyTop(viewer.id, {
      now: futureNow,
      bypassCache: true,
    });
    expect(result).toBeNull();
  });
});
