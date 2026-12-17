import { ChatMessage } from '@oomfy/shared';
import { CassandraDatabase } from '../../database/cassandra/CassandraDatabase.js';
import { CASSANDRA_TABLES } from '../../database/cassandra/CassandraSchemas.js';
import { InsertMessageInput, StoredMessageDoc } from '../chat/ChatRepositoryTypes.js';
import { CassandraChatHelper } from './CassandraChatHelper.js';
import { CassandraChatMapper } from './CassandraChatMapper.js';
import { CassandraChatRepository } from './CassandraChatRepository.js';
import { CassandraUnreadRepository } from './CassandraUnreadRepository.js';

export class CassandraMessageRepository {
  private static table(name: string) {
    return CassandraDatabase.getDb().table<Record<string, any>>(name);
  }

  public static async insertMessage(data: InsertMessageInput, participantIds?: string[]): Promise<ChatMessage> {
    const built = CassandraChatMapper.buildMessagePersistence(data);
    const pids = participantIds ?? (built.status === 'sent' ? await CassandraChatRepository.getChatParticipants(data.chat_id) : []);
    const writes: Promise<any>[] = [
      this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).insertOne(built.byChatRow),
      this.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).insertOne({
        message_id: data.id, chat_id: data.chat_id, sort_key: built.sortKey,
        sender_id: data.sender_id, quoted_publication_id: built.quotedPubId, created_at: built.nowDate,
      }),
      this.table(CASSANDRA_TABLES.MESSAGES_BY_SENDER).insertOne({
        sender_id: data.sender_id, sort_key: built.sortKey, message_id: data.id, chat_id: data.chat_id, created_at: built.nowDate,
      }),
    ];
    if (built.quotedPubId) {
      writes.push(this.table(CASSANDRA_TABLES.MESSAGES_BY_QUOTED_PUBLICATION).insertOne({
        quoted_publication_id: built.quotedPubId, message_id: data.id, chat_id: data.chat_id, sort_key: built.sortKey,
      }));
    }
    if (built.status === 'sent' && pids.length > 0) {
      writes.push(CassandraUnreadRepository.insertForRecipients(pids, data.sender_id, data.chat_id, data.id, built.sortKey, built.nowDate));
    }
    await Promise.all(writes);
    return built.publicMessage;
  }

  public static async findRawById(id: string): Promise<StoredMessageDoc | null> {
    const lookup = await this.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).findOne({ message_id: id });
    if (!lookup?.chat_id || !lookup?.sort_key) return null;
    const row = await this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).findOne({ chat_id: String(lookup.chat_id), sort_key: String(lookup.sort_key) });
    return row?.message_id ? CassandraChatMapper.mapMessageRow(row, undefined, true) : null;
  }

  public static async findById(id: string): Promise<ChatMessage | null> {
    const lookup = await this.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).findOne({ message_id: id });
    if (!lookup?.chat_id || !lookup?.sort_key) return null;
    const row = await this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).findOne({ chat_id: String(lookup.chat_id), sort_key: String(lookup.sort_key) });
    return row?.message_id ? CassandraChatMapper.mapMessageRow(row, undefined, false) : null;
  }

  public static async findByIdInChat(id: string, chatId: string): Promise<ChatMessage | null> {
    const lookup = await this.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).findOne({ message_id: id });
    if (!lookup?.chat_id || String(lookup.chat_id) !== chatId || !lookup?.sort_key) return null;
    const row = await this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).findOne({ chat_id: chatId, sort_key: String(lookup.sort_key) });
    return row?.message_id ? CassandraChatMapper.mapMessageRow(row, undefined, false) : null;
  }

  public static async deleteMessage(id: string, participantIds?: string[]): Promise<boolean> {
    const lookup = await this.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).findOne({ message_id: id });
    if (!lookup?.chat_id || !lookup?.sort_key) return false;
    const chatId = String(lookup.chat_id), sortKey = String(lookup.sort_key), senderId = String(lookup.sender_id);
    const pids = participantIds ?? await CassandraChatRepository.getChatParticipants(chatId);
    const deletes: Promise<any>[] = [
      this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).deleteOne({ chat_id: chatId, sort_key: sortKey }),
      this.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).deleteOne({ message_id: id }),
      this.table(CASSANDRA_TABLES.MESSAGES_BY_SENDER).deleteOne({ sender_id: senderId, sort_key: sortKey }),
      CassandraUnreadRepository.deleteForRecipients(pids, senderId, chatId, id),
    ];
    if (lookup.quoted_publication_id) {
      deletes.push(this.table(CASSANDRA_TABLES.MESSAGES_BY_QUOTED_PUBLICATION).deleteOne({
        quoted_publication_id: String(lookup.quoted_publication_id), message_id: id,
      }));
    }
    await Promise.all(deletes);
    return true;
  }

  public static async listChatMessages(chatId: string, limit: number = 30, olderId?: string): Promise<ChatMessage[]> {
    const filter: Record<string, any> = { chat_id: chatId };
    if (olderId) {
      const lookup = await this.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).findOne({ message_id: olderId });
      if (!lookup?.sort_key || String(lookup.chat_id) !== chatId) return [];
      filter.sort_key = { $lt: String(lookup.sort_key) };
    }
    const rows = (await this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).find(filter, { limit }).toArray())
      .filter((r) => Boolean(r?.message_id && r?.sender_id))
      .reverse();
    const memberMap = await CassandraChatHelper.hydrateMembersMap(rows.map((r) => String(r.sender_id)));
    return rows.map((r) => CassandraChatMapper.mapMessageRow(r, memberMap, false));
  }

  public static async listChatMessagesSince(chatId: string, sinceDate: Date, limit = 50): Promise<ChatMessage[]> {
    const rows = (await this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT)
      .find({ chat_id: chatId, sort_key: { $gt: CassandraChatHelper.buildSinceSortKey(sinceDate) } }, { limit })
      .toArray())
      .filter((r) => Boolean(r?.message_id && r?.sender_id))
      .reverse();
    const memberMap = await CassandraChatHelper.hydrateMembersMap(rows.map((r) => String(r.sender_id)));
    return rows.map((r) => CassandraChatMapper.mapMessageRow(r, memberMap, false));
  }

  public static countUnreadMessages(userId: string): Promise<number> {
    return CassandraUnreadRepository.countUnreadMessages(userId);
  }

  public static countUnreadByChat(userId: string): Promise<Map<string, number>> {
    return CassandraUnreadRepository.countUnreadByChat(userId);
  }

  public static markChatMessagesAsRead(chatId: string, userId: string): Promise<void> {
    return CassandraUnreadRepository.markChatMessagesAsRead(chatId, userId);
  }
}
