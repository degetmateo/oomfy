import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { v7 as uuidv7 } from 'uuid';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { PostgresPool } from '../src/infrastructure/database/postgres/PostgresPool.js';
import { CassandraDatabase } from '../src/infrastructure/database/cassandra/CassandraDatabase.js';
import { CassandraMigrationRunner } from '../src/infrastructure/database/cassandra/CassandraMigrationRunner.js';
import { MongoToCassandraChatMigrator } from '../src/infrastructure/database/cassandra/MongoToCassandraChatMigrator.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { CassandraChatRepository } from '../src/infrastructure/repositories/cassandra/CassandraChatRepository.js';
import { CassandraMessageRepository } from '../src/infrastructure/repositories/cassandra/CassandraMessageRepository.js';
import { PasswordHasher } from '../src/infrastructure/adapters/PasswordHasher.js';
import { ChatService } from '../src/services/chat/ChatService.js';
import { MessageService } from '../src/services/chat/MessageService.js';
import { ReportService } from '../src/services/reports/ReportService.js';
import { AccountLifecycleService } from '../src/services/users/AccountLifecycleService.js';
import { SocketGateway } from '../src/socket/SocketGateway.js';
import { WebPushService } from '../src/services/notifications/WebPushService.js';
import { UrlPreviewAdapter } from '../src/infrastructure/adapters/UrlPreviewAdapter.js';
import { deleteChatCascade } from './helpers/cassandraTestCleanup.js';

function timed<T>(label: string, timings: Record<string, number>, fn: () => Promise<T>): Promise<T> {
  const start = performance.now();
  return fn().finally(() => { timings[label] = Math.round(performance.now() - start); });
}

describe('Hito 80: Cassandra (Astra DB) Chat & Messaging System Integration', () => {
  const userA = { id: uuidv7(), username: `cas_a_${Date.now().toString(36)}`, name: 'Cas User A' };
  const userB = { id: uuidv7(), username: `cas_b_${Date.now().toString(36)}`, name: 'Cas User B' };
  const userC = { id: uuidv7(), username: `cas_c_${Date.now().toString(36)}`, name: 'Cas User C' };
  const passwordPlain = 'TestPass!123';
  const createdChatIds: string[] = [];
  const createdReportIds: string[] = [];
  const timings: Record<string, number> = {};
  let chatAB = '';
  let chatAC = '';

  beforeAll(async () => {
    await Promise.all([MongoDatabase.connect(), CassandraDatabase.connect()]);
    await CassandraMigrationRunner.ensureTables();
    vi.spyOn(SocketGateway, 'broadcastChatMessage').mockImplementation(() => {});
    vi.spyOn(SocketGateway, 'broadcastDeleteMessage').mockImplementation(() => {});
    vi.spyOn(SocketGateway, 'sendToUser').mockImplementation(() => {});
    vi.spyOn(SocketGateway, 'disconnectUser').mockImplementation(() => {});
    vi.spyOn(WebPushService, 'sendPushToUser').mockResolvedValue(0);
    vi.spyOn(UrlPreviewAdapter, 'getPreviews').mockResolvedValue([]);

    await Promise.all([
      MongoMemberRepository.createOrUpdate({ id: userA.id, username: userA.username, name: userA.name, role: 'member' }),
      MongoMemberRepository.createOrUpdate({ id: userB.id, username: userB.username, name: userB.name, role: 'member' }),
      MongoMemberRepository.createOrUpdate({ id: userC.id, username: userC.username, name: userC.name, role: 'member' }),
    ]);

    const hash = await PasswordHasher.hash(passwordPlain);
    await PostgresPool.getInstance().query(
      `INSERT INTO members (id, username, email, password, role, status, terms_accepted)
       VALUES ($1, $2, $3, $4, 'member', 'active', true)
       ON CONFLICT (id) DO NOTHING`,
      [userA.id, userA.username, `${userA.username}@test.oomfy`, hash]
    );
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    console.log('📊 Cassandra Chat Timings (ms):', timings);
    await Promise.all([
      chatAB ? deleteChatCascade(chatAB, [userA.id, userB.id]) : Promise.resolve(),
      chatAC ? deleteChatCascade(chatAC, [userA.id, userC.id]) : Promise.resolve(),
      ...createdChatIds
        .filter((cid) => cid !== chatAB && cid !== chatAC)
        .map((cid) => deleteChatCascade(cid, [userA.id, userB.id, userC.id])),
    ]);
    const db = MongoDatabase.getDb();
    await Promise.all([
      db.collection('members').deleteMany({ id: { $in: [userA.id, userB.id, userC.id] } }),
      db.collection('notifications').deleteMany({ $or: [{ recipient_id: { $in: [userA.id, userB.id, userC.id] } }, { 'sender.id': { $in: [userA.id, userB.id, userC.id] } }] }),
      createdReportIds.length ? db.collection('reports').deleteMany({ id: { $in: createdReportIds } }) : Promise.resolve(),
      PostgresPool.getInstance().query('DELETE FROM members WHERE id = $1', [userA.id]).catch(() => {}),
    ]);
    await CassandraDatabase.close();
    await MongoDatabase.close();
    await PostgresPool.close();
  });

  it('creates private chats idempotently and deterministically under concurrent requests', async () => {
    const first = await timed('createPrivateChat', timings, () => ChatService.getOrCreatePrivateChat(userA, userB.username));
    expect(first.isNew).toBe(true);
    chatAB = first.id;
    createdChatIds.push(chatAB);

    const [reverse, concurrent] = await Promise.all([
      ChatService.getOrCreatePrivateChat(userB, userA.username),
      ChatService.getOrCreatePrivateChat(userA, userB.username),
    ]);
    expect(reverse.id).toBe(chatAB);
    expect(reverse.isNew).toBe(false);
    expect(concurrent.id).toBe(chatAB);

    const ac = await ChatService.getOrCreatePrivateChat(userA, userC.username);
    chatAC = ac.id;
    createdChatIds.push(chatAC);
  }, 15_000);

  it('handles send, media_meta redaction, reply_to IDOR check, pagination, since-sync, unread & read, delete, and reporting', async () => {
    const m1 = await timed('sendMessage', timings, () =>
      MessageService.sendMessage(chatAB, userA, {
        content: 'Primero con media',
        media_urls: ['https://cdn.example.com/1.png'],
        media_meta: [{ url: 'https://cdn.example.com/1.png', source: 'imgbb', delete_url: 'https://ibb.co/del/secret-1', imgbb_id: 'img-1' }],
      })
    );
    expect(m1).not.toHaveProperty('media_meta');
    expect(JSON.stringify(m1)).not.toContain('secret-1');

    // IDOR: replying to m1 from chatAC must be rejected
    await expect(
      MessageService.sendMessage(chatAC, userA, { content: 'cross-chat reply', reply_to_id: m1.id })
    ).rejects.toThrow('no pertenece a este chat');

    const m2 = await MessageService.sendMessage(chatAB, userA, { content: 'Segundo (respuesta)', reply_to_id: m1.id });
    expect(m2.reply_to?.id).toBe(m1.id);

    // Same-millisecond tie-break ordering
    const fixedIso = new Date(Date.now() + 5000).toISOString();
    const t1 = await CassandraMessageRepository.insertMessage({
      id: '019f0000-0000-7000-8000-000000000001', chat_id: chatAB, sender_id: userA.id,
      sender: { id: userA.id, username: userA.username, name: userA.name, icon_url: null },
      content: 'Tie A', created_at: fixedIso, updated_at: fixedIso,
    }, [userA.id, userB.id]);
    const t2 = await CassandraMessageRepository.insertMessage({
      id: '019f0000-0000-7000-8000-000000000002', chat_id: chatAB, sender_id: userA.id,
      sender: { id: userA.id, username: userA.username, name: userA.name, icon_url: null },
      content: 'Tie B', created_at: fixedIso, updated_at: fixedIso,
    }, [userA.id, userB.id]);

    const unreadB = await timed('countUnreadMessages', timings, () => MessageService.getUnreadCount(userB.id));
    expect(unreadB).toBe(4);

    const chatsB = await timed('listUserChats', timings, () => ChatService.listUserChats(userB.id));
    expect(chatsB.some((c) => c.id === chatAB)).toBe(true);

    // Pagination & tie-break
    const page1 = await timed('listChatMessages', timings, () => CassandraMessageRepository.listChatMessages(chatAB, 2));
    expect(page1.map((m) => m.id)).toEqual([t1.id, t2.id]);
    const page2 = await CassandraMessageRepository.listChatMessages(chatAB, 2, t1.id);
    expect(page2.map((m) => m.id)).toEqual([m1.id, m2.id]);

    // Since-sync
    const sinceMsgs = await CassandraMessageRepository.listChatMessagesSince(chatAB, new Date(Date.parse(fixedIso) - 1), 10);
    expect(sinceMsgs.map((m) => m.id)).toEqual([t1.id, t2.id]);

    // Mark read drops unread to 0 and sets status to seen
    await timed('markChatMessagesAsRead', timings, () => MessageService.markAsRead(chatAB, userB.id));
    expect(await MessageService.getUnreadCount(userB.id)).toBe(0);
    expect((await CassandraMessageRepository.findById(m1.id))?.status).toBe('seen');

    // Report message
    const rep = await ReportService.createReport({ id: userB.id, username: userB.username }, {
      target_type: 'message', target_id: m1.id, reason: 'spam',
    });
    createdReportIds.push(rep.id);
    expect(rep.target_username).toBe(userA.username);

    // Delete: unauthorized user rejected, owner allowed & updates last_message
    await expect(MessageService.deleteMessage(t2.id, userB.id, 'member')).rejects.toThrow('No tienes permisos');
    await CassandraChatRepository.updateLastMessage(chatAB, { id: t2.id, content: t2.content, sender_id: userA.id, created_at: t2.created_at }, [userA.id, userB.id]);
    expect(await MessageService.deleteMessage(t2.id, userA.id, 'member')).toBe(true);
    expect(await CassandraMessageRepository.findById(t2.id)).toBeNull();
    const chatAfterDel = await CassandraChatRepository.getChatById(chatAB);
    expect(chatAfterDel?.last_message?.id).toBe(t1.id);
  }, 20_000);

  it('exports user chats/messages without media_meta, deletes account across Cassandra, and keeps migrated parity', async () => {
    const exported = await AccountLifecycleService.exportMyData(userA.id);
    expect(exported.chats.length).toBeGreaterThanOrEqual(2);
    expect(exported.messages.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(exported)).not.toContain('secret-1');

    await AccountLifecycleService.deleteMyAccount(userA.id, passwordPlain);
    expect(await CassandraChatRepository.listUserChats(userA.id)).toEqual([]);
    expect(await CassandraMessageRepository.countUnreadMessages(userA.id)).toBe(0);
    expect(await CassandraChatRepository.getChatParticipants(chatAB)).toEqual([userB.id]);

    const parity = await MongoToCassandraChatMigrator.verify();
    expect(parity.matched).toBe(true);
  }, 20_000);
});
