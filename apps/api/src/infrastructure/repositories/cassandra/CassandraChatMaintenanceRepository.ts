import { CassandraDatabase } from '../../database/cassandra/CassandraDatabase.js';
import { CASSANDRA_TABLES } from '../../database/cassandra/CassandraSchemas.js';
import { ChatLastMessage, ChatParticipant, ChatUserSyncPatch } from '../chat/ChatRepositoryTypes.js';
import { CassandraChatHelper } from './CassandraChatHelper.js';
import { CassandraChatRepository } from './CassandraChatRepository.js';

export class CassandraChatMaintenanceRepository {
  private static table(name: string) {
    return CassandraDatabase.getDb().table<Record<string, any>>(name);
  }

  public static async removeUserFromAllChats(userId: string): Promise<void> {
    const userChats = await this.table(CASSANDRA_TABLES.USER_CHATS).find({ user_id: userId }).toArray();
    await Promise.all([
      this.table(CASSANDRA_TABLES.USER_CHATS).deleteMany({ user_id: userId }),
      this.table(CASSANDRA_TABLES.UNREAD_MESSAGES_BY_USER).deleteMany({ user_id: userId }),
    ]);

    await CassandraChatHelper.runBounded(userChats, 5, async (uc) => {
      const chatId = String(uc.chat_id);
      const chat = await this.table(CASSANDRA_TABLES.CHATS).findOne({ chat_id: chatId });
      if (!chat) return;
      const prevIds: string[] = Array.isArray(chat.participant_ids) ? chat.participant_ids.map(String) : [];
      const nextIds = prevIds.filter((id) => id !== userId);
      if (nextIds.length === 0) {
        const deletes: Promise<void>[] = [
          this.table(CASSANDRA_TABLES.CHATS).deleteOne({ chat_id: chatId }),
          this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).deleteMany({ chat_id: chatId }),
        ];
        if (chat.type === 'private' && prevIds.length === 2) {
          deletes.push(this.table(CASSANDRA_TABLES.PRIVATE_CHAT_PAIRS).deleteOne({
            pair_key: CassandraChatHelper.buildPrivatePairKey(prevIds[0], prevIds[1]),
          }));
        }
        await Promise.all(deletes);
        return;
      }

      const prevParts = CassandraChatHelper.parseJsonSafe<ChatParticipant[]>(chat.participants_json, []);
      const nextPartsJson = JSON.stringify(prevParts.filter((p) => String(p.id || p.user_id) !== userId));
      const updates: Promise<any>[] = [
        this.table(CASSANDRA_TABLES.CHATS).updateOne(
          { chat_id: chatId },
          { $set: { participant_ids: nextIds, participants_json: nextPartsJson } }
        ),
        ...nextIds.map((pid) =>
          this.table(CASSANDRA_TABLES.USER_CHATS).updateOne(
            { user_id: pid, chat_id: chatId },
            { $set: { participant_ids: nextIds, participants_json: nextPartsJson } }
          )
        ),
      ];
      if (chat.type === 'private' && prevIds.length === 2) {
        updates.push(this.table(CASSANDRA_TABLES.PRIVATE_CHAT_PAIRS).deleteOne({
          pair_key: CassandraChatHelper.buildPrivatePairKey(prevIds[0], prevIds[1]),
        }));
      }
      await Promise.all(updates);
    });
  }

  public static async syncUserProfileInChats(userId: string, username: string, updates: ChatUserSyncPatch): Promise<void> {
    if (!updates.name && updates.icon_url === undefined && !updates.username) return;
    const userChats = await this.table(CASSANDRA_TABLES.USER_CHATS).find({ user_id: userId }).toArray();
    await CassandraChatHelper.runBounded(userChats, 5, async (uc) => {
      const chatId = String(uc.chat_id);
      const chat = await this.table(CASSANDRA_TABLES.CHATS).findOne({ chat_id: chatId });
      if (!chat) return;
      const parts = CassandraChatHelper.parseJsonSafe<ChatParticipant[]>(chat.participants_json, []);
      const nextParts = parts.map((p) => {
        if (String(p.id || p.user_id) !== userId && (!username || p.username !== username)) return p;
        return {
          ...p,
          ...(updates.name ? { name: updates.name } : {}),
          ...(updates.username ? { username: updates.username } : {}),
          ...(updates.icon_url !== undefined ? { icon_url: updates.icon_url } : {}),
        };
      });
      const nextJson = JSON.stringify(nextParts);
      const pids: string[] = Array.isArray(chat.participant_ids) ? chat.participant_ids.map(String) : [userId];
      await Promise.all([
        this.table(CASSANDRA_TABLES.CHATS).updateOne({ chat_id: chatId }, { $set: { participants_json: nextJson } }),
        ...pids.map((pid) =>
          this.table(CASSANDRA_TABLES.USER_CHATS).updateOne({ user_id: pid, chat_id: chatId }, { $set: { participants_json: nextJson } })
        ),
      ]);
    });
  }

  public static async refreshLastMessageIfDeleted(chatId: string, deletedMessageId: string, participantIds: string[]): Promise<void> {
    const chat = await CassandraChatRepository.getChatById(chatId);
    if (!chat || chat.last_message?.id !== deletedMessageId) return;
    const latest = await this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).findOne({ chat_id: chatId });
    let nextLast: ChatLastMessage | null = null;
    if (latest?.message_id) {
      const snippet = latest.content
        || (latest.quoted_publication_json ? 'Compartió una publicación' : latest.gif_url ? 'GIF' : (latest.media_urls?.length ? 'Imagen' : 'Mensaje'));
      nextLast = {
        id: String(latest.message_id), content: String(snippet),
        sender_id: String(latest.sender_id), created_at: CassandraChatHelper.toIsoString(latest.created_at),
      };
    }
    await CassandraChatRepository.updateLastMessage(chatId, nextLast, participantIds);
  }
}
