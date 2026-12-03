import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { Server } from '../src/Server.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { ForYouMigrationService } from '../src/infrastructure/database/mongo/ForYouMigrationService.js';
import { MongoIdHelper } from '../src/infrastructure/repositories/mongo/MongoIdHelper.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoAffinityRepository } from '../src/infrastructure/repositories/mongo/MongoAffinityRepository.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';

describe('Topics Catalog & Onboarding Endpoints', () => {
  const server = new Server(5021);
  const userId = uuidv7();
  const username = `topic_tester_${Date.now()}`;
  const token = TokenService.generateAccessToken({ id: userId, username, email: `${username}@test.com`, role: 'member' });

  beforeAll(async () => {
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (p) => p);
    const db = await MongoDatabase.connect();
    await ForYouMigrationService.ensureDefaultTopics(db);
    await MongoMemberRepository.createOrUpdate({ id: userId, username, name: 'Topic Tester', role: 'member' });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await MongoAffinityRepository.deleteByUserId(userId);
    await MongoMemberRepository.deleteById(userId);
    await MongoDatabase.close();
  });

  it('lists active topics publicly and enforces auth on /topics/me', async () => {
    const pubRes = await request(server.app).get('/topics');
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.success).toBe(true);
    expect(pubRes.body.data.some((t: any) => t.slug === 'gaming')).toBe(true);

    const unauthRes = await request(server.app).get('/topics/me');
    expect(unauthRes.status).toBe(401);
  });

  it('rejects <3 or unknown topic slugs and seeds score 5.0 for 3 valid topics', async () => {
    const tooFew = await request(server.app)
      .put('/topics/me/interests')
      .set('Authorization', `Bearer ${token}`)
      .send({ topic_slugs: ['gaming', 'anime'] });
    expect(tooFew.status).toBe(400);

    const unknown = await request(server.app)
      .put('/topics/me/interests')
      .set('Authorization', `Bearer ${token}`)
      .send({ topic_slugs: ['gaming', 'anime', 'tema-inexistente'] });
    expect(unknown.status).toBe(400);

    const ok = await request(server.app)
      .put('/topics/me/interests')
      .set('Authorization', `Bearer ${token}`)
      .send({ topic_slugs: ['gaming', 'anime', 'musica'] });
    expect(ok.status).toBe(200);
    expect(ok.body.data.onboarded).toBe(true);
    expect(ok.body.data.topics).toHaveLength(3);
    expect(ok.body.data.topics.every((t: any) => t.score === 5)).toBe(true);

    const me = await request(server.app).get('/topics/me').set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.onboarded).toBe(true);
    expect(me.body.data.topics.map((t: any) => t.topic_slug).sort()).toEqual(['anime', 'gaming', 'musica']);

    // Verify skip works cleanly
    const memberDoc = await MongoDatabase.getDb().collection('members').findOne(MongoIdHelper.idFilter(userId));
    expect(memberDoc?.topics_onboarded_at).toBeTruthy();
  });
});
