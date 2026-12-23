import { LIMITS } from '@oomfy/shared';
import { CassandraDatabase } from '../../database/cassandra/CassandraDatabase.js';
import { CASSANDRA_TABLES } from '../../database/cassandra/CassandraSchemas.js';
import { ChatLastMessage, ChatParticipant, ChatRecord } from '../chat/ChatRepositoryTypes.js';
import { CassandraChatHelper } from './CassandraChatHelper.js';
import { CassandraChatMapper } from './CassandraChatMapper.js';

export class CassandraChatRepository {
  private static table(name: string) {
    return CassandraDatabase.getDb().table<Record<string, any>>(name);
  }

  public static async isParticipant(chatId: string, userId: string): Promise<boolean> {
    const row = await this.table(CASSANDRA_TABLES.USER_CHATS).findOne(
      { user_id: userId, chat_id: chatId },
      { projection: { chat_id: 1 } }
    );
    return Boolean(row);
  }

  public static async findPrivateChat(userA: string, userB: string): Promise<string | null> {
    const row = await this.table(CASSANDRA_TABLES.PRIVATE_CHAT_PAIRS).findOne(
      { pair_key: CassandraChatHelper.buildPrivatePairKey(userA, userB) },
      { projection: { chat_id: 1 } }
    );
    return row?.chat_id ? String(row.chat_id) : null;
  }

  public static async createPrivateChat(chatId: string, userA: ChatParticipant, userB: ChatParticipant): Promise<ChatRecord> {
    const now = new Date().toISOString();
    const nowDate = new Date(now);
    const participants: ChatParticipant[] = [
      { ...userA, id: String(userA.id), user_id: String(userA.id) },
      { ...userB, id: String(userB.id), user_id: String(userB.id) },
    ];
    const participantIds = [String(userA.id), String(userB.id)];
    const participantsJson = JSON.stringify(participants);
    const pairKey = CassandraChatHelper.buildPrivatePairKey(userA.id, userB.id);

    await Promise.all([
      this.table(CASSANDRA_TABLES.CHATS).insertOne({
        chat_id: chatId, type: 'private', participant_ids: participantIds,
        participants_json: participantsJson, last_message_json: null, created_at: nowDate, updated_at: nowDate,
      }),
      this.table(CASSANDRA_TABLES.PRIVATE_CHAT_PAIRS).insertOne({ pair_key: pairKey, chat_id: chatId, created_at: nowDate }),
      ...participantIds.map((uid) => this.table(CASSANDRA_TABLES.USER_CHATS).insertOne({
        user_id: uid, chat_id: chatId, type: 'private', participant_ids: participantIds,
        participants_json: participantsJson, last_message_json: null, created_at: nowDate, updated_at: nowDate,
      })),
    ]);
    return {
      id: chatId, type: 'private', participant_ids: participantIds,
      participants, last_message: null, created_at: now, updated_at: now,
    };
  }

  public static async listUserChats(userId: string): Promise<ChatRecord[]> {
    const rows = (await this.table(CASSANDRA_TABLES.USER_CHATS).find({ user_id: userId }).toArray())
      .filter((r) => Boolean(r?.chat_id && r?.type));
    rows.sort((a, b) =>
      CassandraChatHelper.getChatActivityMs(b) - CassandraChatHelper.getChatActivityMs(a) ||
      String(b.chat_id).localeCompare(String(a.chat_id))
    );
    const allIds = rows.flatMap((r) => (Array.isArray(r.participant_ids) ? r.participant_ids.map(String) : []));
    const memberMap = await CassandraChatHelper.hydrateMembersMap(allIds);
    return rows.map((r) => CassandraChatMapper.mapChatRow(r, memberMap));
  }

  public static async listUserChatsPage(
    userId: string,
    options: { limit?: number; cursor?: string | null } = {}
  ): Promise<{ chats: ChatRecord[]; hasMore: boolean; nextCursor: string | null }> {
    const limit = Math.min(Math.max(1, Math.floor(options.limit || LIMITS.CHATS_PAGE_LIMIT_DEFAULT)), LIMITS.CHATS_PAGE_LIMIT_MAX);
    const parsedCursor = CassandraChatHelper.parseChatCursor(options.cursor);
    const rows = (await this.table(CASSANDRA_TABLES.USER_CHATS).find({ user_id: userId }).toArray())
      .filter((r) => Boolean(r?.chat_id && r?.type))
      .map((row) => ({
        row,
        chatId: String(row.chat_id),
        activityMs: CassandraChatHelper.getChatActivityMs(row),
      }))
      .sort((a, b) => b.activityMs - a.activityMs || b.chatId.localeCompare(a.chatId));

    const filtered = parsedCursor
      ? rows.filter((item) =>
          item.activityMs < parsedCursor.ts ||
          (item.activityMs === parsedCursor.ts && item.chatId.localeCompare(parsedCursor.id) < 0)
        )
      : rows;

    const sliced = filtered.slice(0, limit + 1);
    const hasMore = sliced.length > limit;
    const pageItems = sliced.slice(0, limit);
    const allIds = pageItems.flatMap((item) =>
      Array.isArray(item.row.participant_ids) ? item.row.participant_ids.map(String) : []
    );
    const memberMap = await CassandraChatHelper.hydrateMembersMap(allIds);
    const chats = pageItems.map((item) => CassandraChatMapper.mapChatRow(item.row, memberMap));
    const tail = pageItems[pageItems.length - 1];
    const nextCursor = hasMore && tail ? CassandraChatHelper.encodeChatCursor(tail.activityMs, tail.chatId) : null;
    return { chats, hasMore, nextCursor };
  }

  public static async updateLastMessage(chatId: string, lastMessage: ChatLastMessage | null, participantIds?: string[]): Promise<void> {
    const pids = participantIds && participantIds.length > 0 ? participantIds : await this.getChatParticipants(chatId);
    if (pids.length === 0) return;
    const lastJson = lastMessage
      ? JSON.stringify({ ...lastMessage, id: String(lastMessage.id), sender_id: String(lastMessage.sender_id) })
      : null;
    const updatedAt = lastMessage ? new Date(CassandraChatHelper.toIsoString(lastMessage.created_at)) : new Date();
    await Promise.all([
      this.table(CASSANDRA_TABLES.CHATS).updateOne({ chat_id: chatId }, { $set: { last_message_json: lastJson, updated_at: updatedAt } }),
      ...pids.map((uid) =>
        this.table(CASSANDRA_TABLES.USER_CHATS).updateOne({ user_id: uid, chat_id: chatId }, { $set: { last_message_json: lastJson, updated_at: updatedAt } })
      ),
    ]);
  }

  public static async getChatParticipants(chatId: string): Promise<string[]> {
    const row = await this.table(CASSANDRA_TABLES.CHATS).findOne({ chat_id: chatId }, { projection: { participant_ids: 1 } });
    return Array.isArray(row?.participant_ids) ? row.participant_ids.map(String) : [];
  }

  public static async getChatById(chatId: string): Promise<ChatRecord | null> {
    const row = await this.table(CASSANDRA_TABLES.CHATS).findOne({ chat_id: chatId });
    return row?.chat_id ? CassandraChatMapper.mapChatRow(row) : null;
  }
}
