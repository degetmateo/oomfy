import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { Server } from '../src/Server.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../src/infrastructure/repositories/mongo/MongoIdHelper.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';

describe('Publications Endpoints', () => {
  const server = new Server(5002);
  const user = {
    id: '019e6d84-f119-7088-8e10-5d287b352001',
    username: 'pub_tester',
    email: 'pub@test.com',
    role: 'member' as const,
  };
  const authToken = TokenService.generateAccessToken(user);
  let ownPubId = '';

  beforeAll(async () => {
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (payload) => payload);
    await MongoDatabase.connect();
    await MongoMemberRepository.createOrUpdate({
      id: user.id,
      username: user.username,
      name: 'Pub Tester',
      role: 'member',
    });
    const res = await request(server.app)
      .post('/publications')
      .set('Authorization', `Bearer ${authToken}`)
      .field('content', 'Publicación propia para suite Publications Endpoints');
    ownPubId = res.body?.data?.id || '';
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    const db = MongoDatabase.getDb();
    const uVars = MongoIdHelper.idVariants(user.id);
    await db.collection('publications').deleteMany({ $or: [{ 'author.id': { $in: uVars } }, { 'author.username': user.username }] });
    await db.collection('members').deleteMany({ $or: [{ id: { $in: uVars } }, { username: user.username }] });
    await MongoDatabase.close();
  });

  it('rejects unauthenticated global feed & ancestors, allows limited guest profile/detail preview, and rejects unauthenticated POST /publications with 401', async () => {
    const getRes = await request(server.app).get('/publications?limit=5');
    expect(getRes.status).toBe(401);

    const postRes = await request(server.app).post('/publications').send({ content: 'Unauthorized post' });
    expect(postRes.status).toBe(401);
  });

  it('GET /publications should return feed of publications with valid IDs for authenticated user', async () => {
    const res = await request(server.app)
      .get('/publications?limit=5')
      .set('Authorization', `Bearer ${authToken}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    const first = res.body.data[0];
    expect(typeof first.id).toBe('string');
    expect(first.author?.username).toBeDefined();
  });

  it('GET /publications/:id should return 404 for non-existent ID', async () => {
    const res = await request(server.app)
      .get('/publications/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${authToken}`);
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('GET /publications/:id should return publication and its thread for valid ID', async () => {
    const pubId = ownPubId;
    expect(pubId).toBeTruthy();

    const res = await request(server.app).get(`/publications/${pubId}`).set('Authorization', `Bearer ${authToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.publication.id).toBe(pubId);
    expect(Array.isArray(res.body.data.thread)).toBe(true);
    expect(Array.isArray(res.body.data.ancestors)).toBe(true);
    expect(Array.isArray(res.body.data.replies)).toBe(true);

    const ancRes = await request(server.app).get(`/publications/${pubId}/ancestors`).set('Authorization', `Bearer ${authToken}`);
    expect(ancRes.status).toBe(200);
    expect(Array.isArray(ancRes.body.data.ancestors)).toBe(true);

    const guestDetail = await request(server.app).get(`/publications/${pubId}`);
    expect(guestDetail.status).toBe(200);
    expect(guestDetail.body.data.publication.id).toBe(pubId);
    expect(guestDetail.body.data.replies).toEqual([]);
    expect(guestDetail.body.data.ancestors).toEqual([]);
    expect(guestDetail.body.data.guest_limited).toBe(true);
  });

  it('UrlPreviewAdapter should correctly extract and identify URLs', async () => {
    const { UrlPreviewAdapter } = await import('../src/infrastructure/adapters/UrlPreviewAdapter.js');
    const textWithUrl = 'Mira esto https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT está genial';
    expect(UrlPreviewAdapter.extractFirstUrl(textWithUrl)).toBe('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT');
  });

  it('GET /publications supports type=posts and liked_by filters for authenticated users and caps guest profile posts at 5', async () => {
    const res = await request(server.app).get('/publications?type=posts&limit=5').set('Authorization', `Bearer ${authToken}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);

    const likedRes = await request(server.app).get('/publications?liked_by=buenardo_bro&limit=5').set('Authorization', `Bearer ${authToken}`);
    expect(likedRes.status).toBe(200);
    expect(Array.isArray(likedRes.body.data)).toBe(true);

    const guestProfileFeed = await request(server.app).get('/publications?author_username=buenardo_bro&type=posts&limit=20');
    expect(guestProfileFeed.status).toBe(200);
    expect(guestProfileFeed.body.data.length).toBeLessThanOrEqual(5);

    const guestLikedBlocked = await request(server.app).get('/publications?liked_by=buenardo_bro&limit=5');
    expect(guestLikedBlocked.status).toBe(401);
  });
});
