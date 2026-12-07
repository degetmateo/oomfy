import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { Server } from '../src/Server.js';
import { ThreadPublicationBuilder } from '../src/domain/ThreadPublicationBuilder.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../src/infrastructure/repositories/mongo/MongoIdHelper.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoBlockRepository } from '../src/infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoIdempotencyRepository } from '../src/infrastructure/repositories/mongo/MongoIdempotencyRepository.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';
import { MediaStorageService } from '../src/services/media/MediaStorageService.js';

const FAKE_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01]),
]);

describe('Thread Creation API (POST /publications/threads)', () => {
  const server = new Server(5029);
  const authorId = '019e6d84-f119-7088-8e10-5d287b499001';
  const adminId = '019e6d84-f119-7088-8e10-5d287b499002';
  const otherId = '019e6d84-f119-7088-8e10-5d287b499003';
  const authorToken = TokenService.generateAccessToken({ id: authorId, username: 'thread_creator_1', email: 'tc1@test.com', role: 'member' });
  const adminToken = TokenService.generateAccessToken({ id: adminId, username: 'thread_admin_1', email: 'ta1@test.com', role: 'admin' });
  const otherToken = TokenService.generateAccessToken({ id: otherId, username: 'thread_other_1', email: 'to1@test.com', role: 'member' });

  beforeAll(async () => {
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (payload) => payload);
    vi.spyOn(MediaStorageService, 'upload').mockImplementation(async (buf) => ({
      url: `https://cdn.example.com/mock-${buf.length}-${Math.random().toString(36).slice(2, 6)}.png`,
      source: 'imgbb',
      bytes: buf.byteLength,
      cloudinary_public_id: null,
      delete_url: null,
      imgbb_id: 'mock-id',
    }));
    const db = await MongoDatabase.connect();
    await MongoIdempotencyRepository.ensureIndexes(db, (col, spec, opts) => col.createIndex(spec, opts));
    await MongoMemberRepository.createOrUpdate({ id: authorId, username: 'thread_creator_1', name: 'Thread Creator', publication_count: 0 });
    await MongoMemberRepository.createOrUpdate({ id: adminId, username: 'thread_admin_1', name: 'Thread Admin', role: 'admin', publication_count: 0 });
    await MongoMemberRepository.createOrUpdate({ id: otherId, username: 'thread_other_1', name: 'Thread Other', publication_count: 0 });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    const db = MongoDatabase.getDb();
    const idVars = [authorId, adminId, otherId].flatMap((id) => MongoIdHelper.idVariants(id));
    await db.collection('notifications').deleteMany({ $or: [{ recipient_id: { $in: idVars } }, { sender_id: { $in: idVars } }] });
    await db.collection('blocks').deleteMany({ $or: [{ blocker_id: { $in: idVars } }, { blocked_id: { $in: idVars } }] });
    await db.collection('idempotency_keys').deleteMany({ user_id: { $in: [authorId, adminId, otherId] } });
    await db.collection('publications').deleteMany({ 'author.id': { $in: idVars } });
    await db.collection('members').deleteMany({ id: { $in: idVars } });
    await MongoDatabase.close();
  });

  it('ThreadPublicationBuilder links chain monotonically without persisting previews', () => {
    const chain = ThreadPublicationBuilder.buildChain({
      author: { id: authorId, username: 'thread_creator_1', name: 'Thread Creator', role: 'member', icon_url: null, banner_url: null },
      rootType: 'default',
      targetPublication: null,
      items: [0, 1, 2, 3].map((i) => ({ content: `P${i}`, images: [], embeds: [], poll: null, topics: [] })),
    });
    expect(chain).toHaveLength(4);
    expect(chain[0].type).toBe('default');
    expect(chain[0].comments_count).toBe(1);
    expect(chain[1].parent_publication_id).toBe(chain[0].id);
    expect(chain[1].root_publication_id).toBe(chain[0].id);
    expect(chain[2].thread_ids).toEqual([chain[0].id, chain[1].id]);
    expect(chain[3].comments_count).toBe(0);
    expect(chain[0].author_thread_preview).toBeUndefined();

    const projected = ThreadPublicationBuilder.projectResponse(chain, null, false);
    expect(projected.root.author_thread_preview?.map((p) => p.id)).toEqual([chain[1].id, chain[2].id]);
    expect(projected.root.author_thread_remaining_count).toBe(1);
  });

  it('creates a 4-post thread in one call, increments count once, and paginates subthread', async () => {
    const res = await request(server.app)
      .post('/publications/threads')
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        posts: [
          { content: 'Hilo raíz #1' },
          { content: 'Continuación #2' },
          { content: 'Continuación #3' },
          { content: 'Continuación #4' },
        ],
      });

    expect(res.status).toBe(201);
    const { root, publications } = res.body.data;
    expect(publications).toHaveLength(4);
    expect(root.id).toBe(publications[0].id);
    expect(root.author_thread_preview.map((p: any) => p.id)).toEqual([publications[1].id, publications[2].id]);
    expect(root.author_thread_remaining_count).toBe(1);

    const memberDoc = await MongoMemberRepository.findById(authorId);
    expect(memberDoc?.publication_count).toBe(4);

    const feedRes = await request(server.app)
      .get('/publications?author_username=thread_creator_1&type=posts&limit=10')
      .set('Authorization', `Bearer ${authorToken}`);
    const idsInFeed = feedRes.body.data.map((p: any) => p.id);
    expect(idsInFeed).toContain(root.id);
    expect(idsInFeed).not.toContain(publications[1].id);

    const moreRes = await request(server.app)
      .get(`/publications/${root.id}/subthread?mode=author&offset=2&limit=5`)
      .set('Authorization', `Bearer ${authorToken}`);
    expect(moreRes.status).toBe(200);
    expect(moreRes.body.data.items.map((p: any) => p.id)).toEqual([publications[3].id]);
  }, 15000);

  it('handles multipart images per post index, warnings, GIFs, and poll on root only', async () => {
    const posts = JSON.stringify([
      { content: 'Con imagen y encuesta', image_warnings: ['spoiler'], poll: { options: ['A', 'B'], duration_minutes: 60 } },
      { content: 'Con GIF', tenor: [{ src: 'https://media.tenor.com/thread.gif', index: 0, warning: 'sensitive' }] },
      { content: null },
    ]);
    const res = await request(server.app)
      .post('/publications/threads')
      .set('Authorization', `Bearer ${authorToken}`)
      .field('posts', posts)
      .attach('images_0', FAKE_PNG, 'first.png')
      .attach('images_2', FAKE_PNG, 'third.png');

    expect(res.status).toBe(201);
    const pubs = res.body.data.publications;
    expect(pubs[0].images[0].warning).toBe('spoiler');
    expect(pubs[0].poll?.options).toHaveLength(2);
    expect(pubs[1].images[0].source).toBe('tenor');
    expect(pubs[2].images).toHaveLength(1);

    const badPoll = await request(server.app)
      .post('/publications/threads')
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ posts: [{ content: 'Post 1' }, { content: 'Post 2', poll: { options: ['X', 'Y'], duration_minutes: 60 } }] });
    expect(badPoll.status).toBe(400);
  });

  it('supports quote threads and enforces validation + block checks fail-fast', async () => {
    const targetRes = await request(server.app)
      .post('/publications')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ content: 'Post objetivo para citar en hilo' });
    const targetId = targetRes.body.data.id;

    const quoteRes = await request(server.app)
      .post('/publications/threads')
      .set('Authorization', `Bearer ${authorToken}`)
      .send({
        type: 'quote',
        target_id: targetId,
        posts: [{ content: 'Cita inicial' }, { content: 'Explicación 2' }],
      });
    expect(quoteRes.status).toBe(201);
    expect(quoteRes.body.data.root.type).toBe('quote');
    expect(quoteRes.body.data.root.target_publication.quotes_count).toBe(1);
    expect(quoteRes.body.data.publications[1].type).toBe('reply');
    expect(quoteRes.body.data.publications[1].parent_publication_id).toBe(quoteRes.body.data.root.id);

    const emptyMiddle = await request(server.app)
      .post('/publications/threads')
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ posts: [{ content: 'Uno' }, { content: '   ' }] });
    expect(emptyMiddle.status).toBe(400);

    const tooLong = await request(server.app)
      .post('/publications/threads')
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ posts: [{ content: 'x'.repeat(1025) }, { content: 'Dos' }] });
    expect(tooLong.status).toBe(400);

    const adminLong = await request(server.app)
      .post('/publications/threads')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ posts: [{ content: 'x'.repeat(1200) }, { content: 'Admin dos' }] });
    expect(adminLong.status).toBe(201);

    await MongoBlockRepository.block(otherId, authorId);
    const blockedRes = await request(server.app)
      .post('/publications/threads')
      .set('Authorization', `Bearer ${authorToken}`)
      .send({ type: 'quote', target_id: targetId, posts: [{ content: 'A' }, { content: 'B' }] });
    expect(blockedRes.status).toBe(403);
  });

  it('honours Idempotency-Key for retries and rejects payload mismatch with 422', async () => {
    const key = `idem-thread-${Date.now()}`;
    const body = { posts: [{ content: 'Idempotente 1' }, { content: 'Idempotente 2' }] };

    const first = await request(server.app)
      .post('/publications/threads')
      .set('Authorization', `Bearer ${authorToken}`)
      .set('Idempotency-Key', key)
      .send(body);
    expect(first.status).toBe(201);

    const replay = await request(server.app)
      .post('/publications/threads')
      .set('Authorization', `Bearer ${authorToken}`)
      .set('Idempotency-Key', key)
      .send(body);
    expect(replay.status).toBe(201);
    expect(replay.body.data.root.id).toBe(first.body.data.root.id);

    const mismatch = await request(server.app)
      .post('/publications/threads')
      .set('Authorization', `Bearer ${authorToken}`)
      .set('Idempotency-Key', key)
      .send({ posts: [{ content: 'Distinto 1' }, { content: 'Distinto 2' }] });
    expect(mismatch.status).toBe(422);
  });
});
