import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CassandraChatRepository } from '../src/infrastructure/repositories/cassandra/CassandraChatRepository.js';
import { CassandraMessageRepository } from '../src/infrastructure/repositories/cassandra/CassandraMessageRepository.js';
import { CassandraUnreadRepository } from '../src/infrastructure/repositories/cassandra/CassandraUnreadRepository.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { ChatPrivacyService } from '../src/services/chat/ChatPrivacyService.js';
import { ChatService } from '../src/services/chat/ChatService.js';
import { MessageService } from '../src/services/chat/MessageService.js';
import { ChatController } from '../src/controllers/ChatController.js';

describe('Chat Sync, Per-Chat Unread Counts & Non-Marking Pre-Sync', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('includes per-chat unread_count in ChatService.listUserChats for private and group chats', async () => {
    vi.spyOn(CassandraChatRepository, 'listUserChats').mockResolvedValue([
      {
        id: 'chat-priv-1',
        type: 'private',
        participant_ids: ['u-me', 'u-ana'],
        participants: [],
        last_message: { id: 'm1', content: 'Hola', sender_id: 'u-ana', created_at: '2026-12-17T10:00:00Z' },
        created_at: '2026-12-17T09:00:00Z',
        updated_at: '2026-12-17T10:00:00Z',
      },
      {
        id: 'chat-grp-1',
        type: 'group',
        participant_ids: ['u-me', 'u-ana', 'u-bob'],
        participants: [],
        last_message: null,
        created_at: '2026-12-17T09:00:00Z',
        updated_at: '2026-12-17T09:00:00Z',
      },
    ]);
    vi.spyOn(MongoMemberRepository, 'findManyByIds').mockResolvedValue([
      { id: 'u-ana', username: 'ana', name: 'Ana', role: 'member' } as any,
    ]);
    vi.spyOn(ChatPrivacyService, 'evaluateBatch').mockResolvedValue(
      new Map([['u-ana', { allowed: true }]])
    );
    vi.spyOn(CassandraMessageRepository, 'countUnreadByChat').mockResolvedValue(
      new Map([['chat-priv-1', 3]])
    );

    const chats = await ChatService.listUserChats('u-me');
    expect(chats).toHaveLength(2);
    expect(chats[0].unread_count).toBe(3);
    expect(chats[0].can_message).toBe(true);
    expect(chats[1].unread_count).toBe(0);
    expect(chats[1].can_message).toBe(true);
  });

  it('MessageService.getChatMessages with markRead=false verifies participant access without marking read', async () => {
    const isPartSpy = vi.spyOn(CassandraChatRepository, 'isParticipant').mockResolvedValue(true);
    const markReadSpy = vi.spyOn(CassandraMessageRepository, 'markChatMessagesAsRead').mockResolvedValue();
    const listSpy = vi.spyOn(CassandraMessageRepository, 'listChatMessages').mockResolvedValue([
      { id: 'm1', chat_id: 'chat-1', sender_id: 'u-2', content: 'Hi', created_at: '2026-12-17T10:00:00Z', updated_at: null, status: 'sent' },
    ]);

    const msgs = await MessageService.getChatMessages('chat-1', 'u-me', 30, undefined, false);
    expect(msgs).toHaveLength(1);
    expect(isPartSpy).toHaveBeenCalledWith('chat-1', 'u-me');
    expect(markReadSpy).not.toHaveBeenCalled();
    expect(listSpy).toHaveBeenCalledWith('chat-1', 30, undefined);

    isPartSpy.mockResolvedValueOnce(false);
    await expect(MessageService.getChatMessages('chat-1', 'intruder', 30, undefined, false)).rejects.toThrow('No tienes permisos');

    await MessageService.getChatMessages('chat-1', 'u-me', 30, undefined, true);
    expect(markReadSpy).toHaveBeenCalledWith('chat-1', 'u-me');
  });

  it('ChatController.listMessages parses mark_read=false query param and forwards it to MessageService', async () => {
    const svcSpy = vi.spyOn(MessageService, 'getChatMessages').mockResolvedValue([]);
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const next = vi.fn();

    await ChatController.listMessages(
      { params: { id: 'chat-9' }, query: { limit: '25', mark_read: 'false' }, user: { id: 'u-me' } } as any,
      { status } as any,
      next
    );

    expect(svcSpy).toHaveBeenCalledWith('chat-9', 'u-me', 25, undefined, false);
    expect(status).toHaveBeenCalledWith(200);
    expect(next).not.toHaveBeenCalled();
  });

  it('CassandraUnreadRepository.countUnreadByChat aggregates unread rows per chat in a single cursor scan', async () => {
    const findMock = vi.fn(() => ({
      async *[Symbol.asyncIterator]() {
        yield { chat_id: 'chat-a', message_id: 'm1' };
        yield { chat_id: 'chat-a', message_id: 'm2' };
        yield { chat_id: 'chat-b', message_id: 'm3' };
        yield { chat_id: 'chat-b', message_id: null };
      },
    }));
    vi.spyOn(CassandraUnreadRepository as any, 'table').mockReturnValue({ find: findMock });

    const counts = await CassandraUnreadRepository.countUnreadByChat('u-me');
    expect(findMock).toHaveBeenCalledWith({ user_id: 'u-me' }, { projection: { chat_id: 1, message_id: 1 } });
    expect(counts.get('chat-a')).toBe(2);
    expect(counts.get('chat-b')).toBe(1);
  });
});
