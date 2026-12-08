import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { Server } from '../src/Server.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../src/infrastructure/repositories/mongo/MongoIdHelper.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoFollowRepository } from '../src/infrastructure/repositories/mongo/MongoFollowRepository.js';
import { MongoPublicationRepository } from '../src/infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { CassandraDatabase } from '../src/infrastructure/database/cassandra/CassandraDatabase.js';
import { CassandraMigrationRunner } from '../src/infrastructure/database/cassandra/CassandraMigrationRunner.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';
import { SocketGateway } from '../src/socket/SocketGateway.js';
import { WebPushService } from '../src/services/notifications/WebPushService.js';
import { registerSocketHandlers } from '../src/socket/SocketHandlers.js';
import { deleteChatCascade } from './helpers/cassandraTestCleanup.js';

describe('Chat Privacy Enforcement & Endpoints', () => {
  const server = new Server(5021);
  const ts = Date.now().toString(36);
  const owner = { id: uuidv7(), username: `cp_owner_${ts}`, name: 'CP Owner', email: `cp_owner_${ts}@test.com`, role: 'member' as const };
  const peer = { id: uuidv7(), username: `cp_peer_${ts}`, name: 'CP Peer', email: `cp_peer_${ts}@test.com`, role: 'member' as const };
  const adminUser = { id: uuidv7(), username: `cp_admin_${ts}`, name: 'CP Admin', email: `cp_admin_${ts}@test.com`, role: 'admin' as const };

  const ownerToken = TokenService.generateAccessToken(owner);
  const peerToken = TokenService.generateAccessToken(peer);
  const adminToken = TokenService.generateAccessToken(adminUser);

  const createdChatIds: string[] = [];
  let samplePubId = '';

  beforeAll(async () => {
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (p) => p);
    vi.spyOn(SocketGateway, 'broadcastChatMessage').mockImplementation(() => {});
    vi.spyOn(SocketGateway, 'sendToUser').mockImplementation(() => {});
    vi.spyOn(WebPushService, 'sendPushToUser').mockResolvedValue(0);

    await Promise.all([MongoDatabase.connect(), CassandraDatabase.connect()]);
    await CassandraMigrationRunner.ensureTables();

    await Promise.all([
      MongoMemberRepository.createOrUpdate({ id: owner.id, username: owner.username, name: owner.name, role: 'member' }),
      MongoMemberRepository.createOrUpdate({ id: peer.id, username: peer.username, name: peer.name, role: 'member' }),
      MongoMemberRepository.createOrUpdate({ id: adminUser.id, username: adminUser.username, name: adminUser.name, role: 'admin' }),
    ]);

    const pub = await MongoPublicationRepository.create({
      id: uuidv7(),
      author_id: peer.id,
      author: { id: peer.id, username: peer.username, name: peer.name, role: 'member', icon_url: null, banner_url: null },
      content: 'Post para compartir en chat privacy test',
      type: 'default',
    } as any);
    samplePubId = pub.id;
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    const db = MongoDatabase.getDb();
    const allIds = [owner.id, peer.id, adminUser.id];
    const vars = allIds.flatMap((id) => MongoIdHelper.idVariants(id));
    await Promise.all(createdChatIds.map((cid) => deleteChatCascade(cid, allIds)));
    await db.collection('follows').deleteMany({ $or: [{ follower_id: { $in: vars } }, { followed_id: { $in: vars } }] });
    await db.collection('notifications').deleteMany({ $or: [{ recipient_id: { $in: vars } }, { sender_id: { $in: vars } }] });
    await db.collection('publications').deleteMany({ id: samplePubId });
    await db.collection('members').deleteMany({ username: { $in: [owner.username, peer.username, adminUser.username] } });
    await CassandraDatabase.close();
    await MongoDatabase.close();
  });

  it('rejects unauthenticated or invalid PUT /settings/chat-privacy and updates valid values', async () => {
    const unauth = await request(server.app).put('/settings/chat-privacy').send({ chat_privacy: 'none' });
    expect(unauth.status).toBe(401);

    const invalid = await request(server.app)
      .put('/settings/chat-privacy')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ chat_privacy: 'friends_only' });
    expect(invalid.status).toBe(400);

    const valid = await request(server.app)
      .put('/settings/chat-privacy')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ chat_privacy: 'following' });
    expect(valid.status).toBe(200);
    expect(valid.body.data.chat_privacy).toBe('following');
  });

  it('blocks new chat creation for following/none policies (even for admins) and unlocks when followed', async () => {
    // owner is set to 'following' and does NOT follow peer or admin
    const profRes = await request(server.app)
      .get(`/members/${owner.username}`)
      .set('Authorization', `Bearer ${peerToken}`);
    expect(profRes.status).toBe(200);
    expect(profRes.body.data.can_message).toBe(false);
    expect(profRes.body.data.chat_privacy_reason).toBe('following_only');

    const startDenied = await request(server.app)
      .post('/chats/start')
      .set('Authorization', `Bearer ${peerToken}`)
      .send({ target_username: owner.username });
    expect(startDenied.status).toBe(403);

    const adminDenied = await request(server.app)
      .post('/chats/start')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ target_username: owner.username });
    expect(adminDenied.status).toBe(403);

    // Owner follows peer -> peer can now start chat and send message
    await MongoFollowRepository.follow({
      id: uuidv7(),
      follower_id: owner.id,
      followed_id: peer.id,
      created_at: new Date().toISOString(),
    } as any);

    const profAllowed = await request(server.app)
      .get(`/members/${owner.username}`)
      .set('Authorization', `Bearer ${peerToken}`);
    expect(profAllowed.body.data.can_message).toBe(true);

    const startOk = await request(server.app)
      .post('/chats/start')
      .set('Authorization', `Bearer ${peerToken}`)
      .send({ target_username: owner.username });
    expect(startOk.status).toBe(201);
    const chatId = startOk.body.chatId as string;
    createdChatIds.push(chatId);

    const sendOk = await request(server.app)
      .post('/chats/messages')
      .set('Authorization', `Bearer ${peerToken}`)
      .send({ chat_id: chatId, content: 'Hola cuando me sigues' });
    expect(sendOk.status).toBe(201);
  });

  it('blocks sending messages in pre-existing chats via HTTP, Socket, and share-publication while keeping history readable', async () => {
    const chatId = createdChatIds[0];
    expect(chatId).toBeTruthy();

    // Switch owner to 'none'
    const resNone = await request(server.app)
      .put('/settings/chat-privacy')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ chat_privacy: 'none' });
    expect(resNone.status).toBe(200);

    // Existing chat still lists with can_message: false
    const listRes = await request(server.app)
      .get('/chats')
      .set('Authorization', `Bearer ${peerToken}`);
    expect(listRes.status).toBe(200);
    const chatEntry = (listRes.body.data as any[]).find((c) => c.id === chatId);
    expect(chatEntry).toBeDefined();
    expect(chatEntry.can_message).toBe(false);
    expect(chatEntry.cannot_message_reason).toContain('no acepta mensajes');

    // History remains readable
    const historyRes = await request(server.app)
      .get(`/chats/${chatId}/messages`)
      .set('Authorization', `Bearer ${peerToken}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.length).toBeGreaterThanOrEqual(1);

    // HTTP POST /chats/messages blocked
    const sendBlocked = await request(server.app)
      .post('/chats/messages')
      .set('Authorization', `Bearer ${peerToken}`)
      .send({ chat_id: chatId, content: 'Mensaje bloqueado' });
    expect(sendBlocked.status).toBe(403);

    // Share publication via DM blocked
    const shareBlocked = await request(server.app)
      .post('/chats/share-publication')
      .set('Authorization', `Bearer ${peerToken}`)
      .send({ publication_id: samplePubId, recipient_usernames: [owner.username], content: 'Mira esto' });
    expect(shareBlocked.status).toBe(400);

    // Socket send-message emits error
    const handlers: Record<string, Function> = {};
    const mockSocket: any = {
      id: 'sock-cp-test',
      user: { id: peer.id, username: peer.username, name: peer.name, role: 'member' },
      rooms: new Set([`chat:${chatId}`]),
      join: vi.fn(),
      to: vi.fn().mockReturnValue({ emit: vi.fn() }),
      emit: vi.fn(),
      on: (ev: string, fn: Function) => { handlers[ev] = fn; },
    };
    registerSocketHandlers(mockSocket);
    await handlers['send-message']({ chatId, content: 'Via socket' });
    expect(mockSocket.emit).toHaveBeenCalledWith('error', expect.objectContaining({
      message: expect.stringContaining('no acepta mensajes'),
    }));
  });
});
