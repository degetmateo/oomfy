import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CassandraChatRepository } from '../src/infrastructure/repositories/cassandra/CassandraChatRepository.js';
import { CassandraChatHelper } from '../src/infrastructure/repositories/cassandra/CassandraChatHelper.js';
import { CassandraMessageRepository } from '../src/infrastructure/repositories/cassandra/CassandraMessageRepository.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { CassandraDatabase } from '../src/infrastructure/database/cassandra/CassandraDatabase.js';
import { MongoToCassandraChatMigrator } from '../src/infrastructure/database/cassandra/MongoToCassandraChatMigrator.js';
import { CassandraChatLastMessageReconciler } from '../src/infrastructure/database/cassandra/CassandraChatLastMessageReconciler.js';
import { ChatPrivacyService } from '../src/services/chat/ChatPrivacyService.js';
import { ChatService } from '../src/services/chat/ChatService.js';
import { ChatController } from '../src/controllers/ChatController.js';

describe('Chat Pagination, Migration Idempotency & Last-Message Reconciler', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('paginates user chats DESC by last message timestamp with deterministic chat_id tie-break and slice-only hydration', async () => {
    const rawRows = [
      {
        chat_id: 'chat-a', type: 'private', participant_ids: ['u-me', 'u-a'],
        participants_json: '[]', last_message_json: JSON.stringify({ id: 'm1', content: 'A', sender_id: 'u-a', created_at: '2026-12-20T10:00:00.000Z' }),
        created_at: new Date('2026-12-01T00:00:00.000Z'), updated_at: new Date('2026-12-05T00:00:00.000Z'),
      },
      {
        chat_id: 'chat-b', type: 'private', participant_ids: ['u-me', 'u-b'],
        participants_json: '[]', last_message_json: JSON.stringify({ id: 'm2', content: 'B', sender_id: 'u-b', created_at: '2026-12-20T10:00:00.000Z' }),
        created_at: new Date('2026-12-01T00:00:00.000Z'), updated_at: new Date('2026-12-20T10:00:00.000Z'),
      },
      {
        chat_id: 'chat-c', type: 'private', participant_ids: ['u-me', 'u-c'],
        participants_json: '[]', last_message_json: JSON.stringify({ id: 'm3', content: 'C', sender_id: 'u-c', created_at: '2026-12-19T10:00:00.000Z' }),
        created_at: new Date('2026-12-01T00:00:00.000Z'), updated_at: new Date('2026-12-19T10:00:00.000Z'),
      },
      {
        chat_id: 'chat-d', type: 'private', participant_ids: ['u-me', 'u-d'],
        participants_json: '[]', last_message_json: null,
        created_at: new Date('2026-12-10T00:00:00.000Z'), updated_at: new Date('2026-12-10T00:00:00.000Z'),
      },
    ];
    vi.spyOn(CassandraChatRepository as any, 'table').mockReturnValue({
      find: vi.fn(() => ({ toArray: async () => rawRows })),
    });
    const hydrateSpy = vi.spyOn(CassandraChatHelper, 'hydrateMembersMap').mockResolvedValue(new Map());

    const page1 = await CassandraChatRepository.listUserChatsPage('u-me', { limit: 2 });
    expect(page1.chats.map((c) => c.id)).toEqual(['chat-b', 'chat-a']);
    expect(page1.chats[1].updated_at).toBe('2026-12-20T10:00:00.000Z');
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBeTruthy();
    expect(hydrateSpy).toHaveBeenLastCalledWith(['u-me', 'u-b', 'u-me', 'u-a']);

    const page2 = await CassandraChatRepository.listUserChatsPage('u-me', { limit: 2, cursor: page1.nextCursor });
    expect(page2.chats.map((c) => c.id)).toEqual(['chat-c', 'chat-d']);
    expect(page2.hasMore).toBe(false);
    expect(page2.nextCursor).toBeNull();
    expect(hydrateSpy).toHaveBeenLastCalledWith(['u-me', 'u-c', 'u-me', 'u-d']);
  });

  it('ChatService.listUserChatsPage returns totalUnread across all chats and ChatController forwards pagination fields', async () => {
    vi.spyOn(CassandraChatRepository, 'listUserChatsPage').mockResolvedValue({
      chats: [
        {
          id: 'chat-1', type: 'private', participant_ids: ['u-me', 'u-1'], participants: [],
          last_message: { id: 'm1', content: 'Hi', sender_id: 'u-1', created_at: '2026-12-23T09:00:00.000Z' },
          created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-23T09:00:00.000Z',
        },
      ],
      hasMore: true,
      nextCursor: '1798016400000|chat-1',
    });
    vi.spyOn(CassandraMessageRepository, 'countUnreadByChat').mockResolvedValue(
      new Map([['chat-1', 1], ['chat-older', 4]])
    );
    vi.spyOn(MongoMemberRepository, 'findManyByIds').mockResolvedValue([{ id: 'u-1', username: 'u1', name: 'U1' } as any]);
    vi.spyOn(ChatPrivacyService, 'evaluateBatch').mockResolvedValue(new Map([['u-1', { allowed: true }]]));

    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const next = vi.fn();
    await ChatController.listChats(
      { query: { limit: '1', cursor: '9999999999999|chat-top' }, user: { id: 'u-me' } } as any,
      { status } as any,
      next
    );

    expect(CassandraChatRepository.listUserChatsPage).toHaveBeenCalledWith('u-me', {
      limit: 1,
      cursor: '9999999999999|chat-top',
    });
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({
      success: true,
      data: [expect.objectContaining({ id: 'chat-1', unread_count: 1 })],
      hasMore: true,
      nextCursor: '1798016400000|chat-1',
      totalUnread: 5,
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('MongoToCassandraChatMigrator.run skips entirely when 007 migration is already recorded', async () => {
    const findMock = vi.fn();
    const collectionSpy = vi.fn((name: string) => {
      if (name === 'mongo_migrations') return { findOne: vi.fn().mockResolvedValue({ name: '007_mongo_chats_messages_to_cassandra' }) };
      return { find: findMock };
    });
    vi.spyOn(MongoDatabase, 'getDb').mockReturnValue({ collection: collectionSpy } as any);

    const res = await MongoToCassandraChatMigrator.run();
    expect(res).toEqual({ chats: 0, messages: 0, unreadEntries: 0, skipped: true });
    expect(findMock).not.toHaveBeenCalled();
  });

  it('CassandraChatLastMessageReconciler repairs stale chats/user_chats from messages_by_chat and skips on repeat run', async () => {
    let appliedDoc: any = null;
    const mongoCol = {
      findOne: vi.fn(async () => appliedDoc),
      updateOne: vi.fn(async (_f: any, u: any) => { appliedDoc = { ...u.$set }; }),
    };
    vi.spyOn(MongoDatabase, 'getDb').mockReturnValue({ collection: () => mongoCol } as any);

    const staleChat = {
      chat_id: 'chat-stale',
      participant_ids: ['u-1', 'u-2'],
      last_message_json: JSON.stringify({ id: 'm-old', content: 'Old', sender_id: 'u-1', created_at: '2026-12-04T00:00:00.000Z' }),
      updated_at: new Date('2026-12-04T00:00:00.000Z'),
    };
    const latestMsg = {
      message_id: 'm-new',
      sender_id: 'u-2',
      content: 'Fresh message',
      created_at: new Date('2026-12-23T09:17:12.117Z'),
      media_urls: [],
      embeds_json: '[]',
    };
    const tableMock = (name: string) => {
      if (name === 'chats') {
        return {
          find: () => ({ async *[Symbol.asyncIterator]() { yield staleChat; } }),
        };
      }
      if (name === 'messages_by_chat') {
        return { findOne: vi.fn(async () => latestMsg) };
      }
      return { findOne: vi.fn(async () => null) };
    };
    vi.spyOn(CassandraDatabase, 'getDb').mockReturnValue({ table: tableMock } as any);
    const updateSpy = vi.spyOn(CassandraChatRepository, 'updateLastMessage').mockResolvedValue();

    const first = await CassandraChatLastMessageReconciler.run();
    expect(first).toEqual({ checked: 1, repaired: 1 });
    expect(updateSpy).toHaveBeenCalledWith(
      'chat-stale',
      {
        id: 'm-new',
        content: 'Fresh message',
        sender_id: 'u-2',
        created_at: '2026-12-23T09:17:12.117Z',
      },
      ['u-1', 'u-2']
    );

    updateSpy.mockClear();
    const second = await CassandraChatLastMessageReconciler.run();
    expect(second).toEqual({ checked: 0, repaired: 0, skipped: true });
    expect(updateSpy).not.toHaveBeenCalled();
  });
});
