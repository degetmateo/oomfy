import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { Server } from '../src/Server.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { MongoMigrationRunner } from '../src/infrastructure/database/mongo/MongoMigrationRunner.js';
import { MongoIdHelper } from '../src/infrastructure/repositories/mongo/MongoIdHelper.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoBlockRepository } from '../src/infrastructure/repositories/mongo/MongoBlockRepository.js';
import { WebPushService } from '../src/services/notifications/WebPushService.js';

describe('Accumulated Thread Reply Mentions & Unmentioning', () => {
  const server = new Server(5028);
  const userA = { id: '019e6d84-f229-7088-8e10-5d287b356001', username: 'thread_user_a', email: 'ta@test.com', role: 'member' as const };
  const userB = { id: '019e6d84-f229-7088-8e10-5d287b356002', username: 'thread_user_b', email: 'tb@test.com', role: 'member' as const };
  const userC = { id: '019e6d84-f229-7088-8e10-5d287b356003', username: 'thread_user_c', email: 'tc@test.com', role: 'member' as const };
  const userD = { id: '019e6d84-f229-7088-8e10-5d287b356004', username: 'thread_user_d', email: 'td@test.com', role: 'member' as const };
  const userE = { id: '019e6d84-f229-7088-8e10-5d287b356005', username: 'thread_user_e', email: 'te@test.com', role: 'member' as const };
  const userBlocked = { id: '019e6d84-f229-7088-8e10-5d287b356006', username: 'thread_blocked', email: 'tbl@test.com', role: 'member' as const };
  const allUsers = [userA, userB, userC, userD, userE, userBlocked];

  const tok = (u: typeof userA) => TokenService.generateAccessToken(u);

  beforeAll(async () => {
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (payload) => payload);
    vi.spyOn(WebPushService, 'sendPushToUser').mockResolvedValue(1);
    await MongoDatabase.connect();
    await MongoMigrationRunner.ensureIndexes();
    await Promise.all(
      allUsers.map((u) => MongoMemberRepository.createOrUpdate({ id: u.id, username: u.username, name: u.username, role: 'member' }))
    );
    await MongoBlockRepository.block(userE.id, userBlocked.id);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    const db = MongoDatabase.getDb();
    const ids = allUsers.flatMap((u) => MongoIdHelper.idVariants(u.id));
    const unames = allUsers.map((u) => u.username);
    await Promise.all([
      db.collection('publications').deleteMany({ $or: [{ 'author.id': { $in: ids } }, { 'author._id': { $in: ids } }] }),
      db.collection('notifications').deleteMany({ $or: [{ recipient_id: { $in: ids } }, { 'sender.id': { $in: ids } }] }),
      db.collection('thread_unmentions').deleteMany({ user_id: { $in: ids } }),
      db.collection('blocks').deleteMany({ $or: [{ blocker_id: { $in: ids } }, { blocked_id: { $in: ids } }] }),
      db.collection('members').deleteMany({ $or: [{ id: { $in: ids } }, { username: { $in: unames } }] }),
    ]);
    await MongoDatabase.close();
  });

  it('accumulates reply mentions, notifies all accumulated/body mentions, and honors "Dejar de mencionarme"', async () => {
    const db = MongoDatabase.getDb();

    // 1. A posts root
    const postA = await request(server.app).post('/publications').set('Authorization', `Bearer ${tok(userA)}`)
      .send({ content: 'Publicacion inicial de A' });
    expect(postA.status).toBe(201);
    const idA = postA.body.data.id;

    // 2. B replies to A -> reply_mentions: [A], notifies A ('comment')
    const replyB = await request(server.app).post('/publications').set('Authorization', `Bearer ${tok(userB)}`)
      .send({ type: 'reply', target_id: idA, content: 'Respuesta de B' });
    expect(replyB.status).toBe(201);
    const idB = replyB.body.data.id;
    expect(replyB.body.data.reply_mentions.map((m: any) => m.username)).toEqual([userA.username]);

    // 3. C replies to B and mentions @D + @thread_blocked -> notifies B ('comment'), A ('mention'), D ('mention')
    const replyC = await request(server.app).post('/publications').set('Authorization', `Bearer ${tok(userC)}`)
      .send({ type: 'reply', target_id: idB, content: `Respuesta de C con @${userD.username} y @${userBlocked.username}` });
    expect(replyC.status).toBe(201);
    const idC = replyC.body.data.id;
    expect(replyC.body.data.reply_mentions.map((m: any) => m.username)).toEqual([userB.username, userA.username]);

    const notifsForC = await db.collection('notifications').find({ target_publication_id: { $in: MongoIdHelper.idVariants(idC) } }).toArray();
    expect(notifsForC.find((n) => String(n.recipient_id) === userB.id)?.type).toBe('comment');
    expect(notifsForC.find((n) => String(n.recipient_id) === userA.id)?.type).toBe('mention');
    expect(notifsForC.find((n) => String(n.recipient_id) === userD.id)?.type).toBe('mention');
    expect(notifsForC.find((n) => String(n.recipient_id) === userC.id)).toBeUndefined();

    // 4. E replies to C -> reply_mentions accumulates C, B, A, D (excluding blocked userBlocked)
    const replyE = await request(server.app).post('/publications').set('Authorization', `Bearer ${tok(userE)}`)
      .send({ type: 'reply', target_id: idC, content: 'Respuesta de E al hilo' });
    expect(replyE.status).toBe(201);
    const idE = replyE.body.data.id;
    expect(replyE.body.data.reply_mentions.map((m: any) => m.username)).toEqual([
      userC.username, userB.username, userA.username, userD.username,
    ]);

    const notifsForE = await db.collection('notifications').find({ target_publication_id: { $in: MongoIdHelper.idVariants(idE) } }).toArray();
    expect(notifsForE.find((n) => String(n.recipient_id) === userC.id)?.type).toBe('comment');
    for (const u of [userB, userA, userD]) {
      expect(notifsForE.find((n) => String(n.recipient_id) === u.id)?.type).toBe('mention');
    }
    expect(notifsForE.find((n) => String(n.recipient_id) === userBlocked.id)).toBeUndefined();

    // 5. Auth & 404 guards on /unmention
    expect((await request(server.app).post(`/publications/${idC}/unmention`)).status).toBe(401);
    expect((await request(server.app).post('/publications/019e6d84-0000-7000-8000-000000000000/unmention').set('Authorization', `Bearer ${tok(userA)}`)).status).toBe(404);

    // 6. User A calls "Dejar de mencionarme" on replyC
    const unmRes = await request(server.app).post(`/publications/${idC}/unmention`).set('Authorization', `Bearer ${tok(userA)}`);
    expect(unmRes.status).toBe(200);
    expect(unmRes.body.data.root_publication_id).toBe(idA);
    expect(unmRes.body.data.unmentioned).toBe(true);
    expect(unmRes.body.data.already_unmentioned).toBe(false);
    expect(unmRes.body.data.updated_replies_count).toBe(3);

    // Idempotent second call
    const unmRes2 = await request(server.app).post(`/publications/${idE}/unmention`).set('Authorization', `Bearer ${tok(userA)}`);
    expect(unmRes2.status).toBe(200);
    expect(unmRes2.body.data.already_unmentioned).toBe(true);

    // 7. Fetching detail shows A stripped from reply_mentions and listed in unmentioned_usernames
    const detail = await request(server.app).get(`/publications/${idE}`).set('Authorization', `Bearer ${tok(userA)}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.publication.reply_mentions.map((m: any) => m.username)).toEqual([userC.username, userB.username, userD.username]);
    expect(detail.body.data.publication.unmentioned_usernames).toContain(userA.username);
    expect(detail.body.data.publication.is_unmentioned_in_thread).toBe(true);

    // 8. New reply by D to E mentioning @A explicitly must NOT accumulate or notify A
    const notifsABefore = await db.collection('notifications').countDocuments({ recipient_id: { $in: MongoIdHelper.idVariants(userA.id) } });
    const replyAfter = await request(server.app).post('/publications').set('Authorization', `Bearer ${tok(userD)}`)
      .send({ type: 'reply', target_id: idE, content: `Intentando mencionar @${userA.username} de nuevo` });
    expect(replyAfter.status).toBe(201);
    expect(replyAfter.body.data.reply_mentions.some((m: any) => m.id === userA.id)).toBe(false);

    // Also direct reply to A's root post must NOT notify A
    const directAfter = await request(server.app).post('/publications').set('Authorization', `Bearer ${tok(userB)}`)
      .send({ type: 'reply', target_id: idA, content: 'Respuesta directa tras unmention' });
    expect(directAfter.status).toBe(201);
    expect(directAfter.body.data.reply_mentions).toEqual([]);

    const notifsAAfter = await db.collection('notifications').countDocuments({ recipient_id: { $in: MongoIdHelper.idVariants(userA.id) } });
    expect(notifsAAfter).toBe(notifsABefore);
  }, 20000);

  it('accumulates mentions across batch threads (/publications/threads) while honoring unmentions', async () => {
    const rootRes = await request(server.app).post('/publications').set('Authorization', `Bearer ${tok(userA)}`)
      .send({ content: `Hilo raiz con @${userD.username}` });
    expect(rootRes.status).toBe(201);
    const rootId = rootRes.body.data.id;

    // A unmentions before C replies with a 2-post thread
    await request(server.app).post(`/publications/${rootId}/unmention`).set('Authorization', `Bearer ${tok(userA)}`);

    const threadRes = await request(server.app).post('/publications/threads').set('Authorization', `Bearer ${tok(userC)}`)
      .send({
        type: 'reply',
        target_id: rootId,
        posts: [{ content: `Parte 1 mencionando @${userB.username}` }, { content: 'Parte 2 del hilo' }],
      });
    expect(threadRes.status).toBe(201);
    const [p1, p2] = threadRes.body.data.publications;
    expect(p1.reply_mentions.map((m: any) => m.username)).toEqual([userD.username]);
    expect(p2.reply_mentions.map((m: any) => m.username)).toEqual([userD.username, userB.username]);
  }, 15000);

  it('allows excluding accumulated mentions on reply and thread reply, keeping parent author locked and excluding them from subsequent replies', async () => {
    const db = MongoDatabase.getDb();

    const pA = await request(server.app).post('/publications').set('Authorization', `Bearer ${tok(userA)}`).send({ content: 'Root para exclusion' });
    const idA = pA.body.data.id;
    const pB = await request(server.app).post('/publications').set('Authorization', `Bearer ${tok(userB)}`).send({ type: 'reply', target_id: idA, content: 'Reply B' });
    const idB = pB.body.data.id;
    const pC = await request(server.app).post('/publications').set('Authorization', `Bearer ${tok(userC)}`).send({ type: 'reply', target_id: idB, content: `Reply C mencionando @${userD.username}` });
    const idC = pC.body.data.id;

    // E replies to C excluding A (by username), D (by id), and attempting to exclude direct parent C (must stay locked)
    const pE = await request(server.app).post('/publications').set('Authorization', `Bearer ${tok(userE)}`).send({
      type: 'reply',
      target_id: idC,
      content: 'Reply E selectivo',
      excluded_reply_mentions: [userA.username, userD.id, userC.username],
    });
    expect(pE.status).toBe(201);
    const idE = pE.body.data.id;
    expect(pE.body.data.reply_mentions.map((m: any) => m.username)).toEqual([userC.username, userB.username]);

    const notifsE = await db.collection('notifications').find({ target_publication_id: { $in: MongoIdHelper.idVariants(idE) } }).toArray();
    expect(notifsE.find((n) => String(n.recipient_id) === userC.id)?.type).toBe('comment');
    expect(notifsE.find((n) => String(n.recipient_id) === userB.id)?.type).toBe('mention');
    expect(notifsE.find((n) => String(n.recipient_id) === userA.id)).toBeUndefined();
    expect(notifsE.find((n) => String(n.recipient_id) === userD.id)).toBeUndefined();

    // Follow-up reply by D to E must NOT re-accumulate A
    const pFollow = await request(server.app).post('/publications').set('Authorization', `Bearer ${tok(userD)}`).send({
      type: 'reply',
      target_id: idE,
      content: 'Follow up sin A',
    });
    expect(pFollow.status).toBe(201);
    expect(pFollow.body.data.reply_mentions.map((m: any) => m.username)).toEqual([userE.username, userC.username, userB.username]);

    // Batch reply thread excluding B
    const threadRes = await request(server.app).post('/publications/threads').set('Authorization', `Bearer ${tok(userD)}`).send({
      type: 'reply',
      target_id: idC,
      excluded_reply_mentions: [userB.username, userA.username],
      posts: [{ content: 'Hilo respuesta 1' }, { content: 'Hilo respuesta 2' }],
    });
    expect(threadRes.status).toBe(201);
    const [tp1, tp2] = threadRes.body.data.publications;
    expect(tp1.reply_mentions.map((m: any) => m.username)).toEqual([userC.username]);
    expect(tp2.reply_mentions.map((m: any) => m.username)).toEqual([userC.username]);
  }, 20000);
});
