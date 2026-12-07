import { ChatMessage } from '@oomfy/shared';
import { CassandraDatabase } from '../../database/cassandra/CassandraDatabase.js';
import { CASSANDRA_TABLES } from '../../database/cassandra/CassandraSchemas.js';
import { ChatUserSyncPatch, StoredMessageMediaMeta } from '../chat/ChatRepositoryTypes.js';
import { CassandraChatHelper } from './CassandraChatHelper.js';
import { CassandraChatMapper } from './CassandraChatMapper.js';
import { CassandraChatRepository } from './CassandraChatRepository.js';
import { CassandraUnreadRepository } from './CassandraUnreadRepository.js';

export class CassandraMessageMaintenanceRepository {
  private static table(name: string) {
    return CassandraDatabase.getDb().table<Record<string, any>>(name);
  }

  public static async listBySender(senderId: string): Promise<ChatMessage[]> {
    const refs = await this.table(CASSANDRA_TABLES.MESSAGES_BY_SENDER).find({ sender_id: senderId }).toArray();
    const results: ChatMessage[] = [];
    await CassandraChatHelper.runBounded(refs, 8, async (ref) => {
      const row = await this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).findOne({ chat_id: String(ref.chat_id), sort_key: String(ref.sort_key) });
      if (row?.message_id) results.push(CassandraChatMapper.mapMessageRow(row, undefined, false));
    });
    return results.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }

  public static async listMediaMetaBySender(senderId: string): Promise<StoredMessageMediaMeta[]> {
    const refs = await this.table(CASSANDRA_TABLES.MESSAGES_BY_SENDER).find({ sender_id: senderId }).toArray();
    const collected: StoredMessageMediaMeta[] = [];
    await CassandraChatHelper.runBounded(refs, 8, async (ref) => {
      const row = await this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).findOne(
        { chat_id: String(ref.chat_id), sort_key: String(ref.sort_key) },
        { projection: { media_meta_json: 1 } }
      );
      collected.push(...CassandraChatHelper.parseJsonSafe<StoredMessageMediaMeta[]>(row?.media_meta_json, []));
    });
    return collected;
  }

  public static async deleteAllBySender(senderId: string): Promise<void> {
    const refs = await this.table(CASSANDRA_TABLES.MESSAGES_BY_SENDER).find({ sender_id: senderId }).toArray();
    const chatIds = Array.from(new Set(refs.map((r) => String(r.chat_id))));
    const participantsByChat = new Map<string, string[]>();
    await Promise.all(chatIds.map(async (cid) => participantsByChat.set(cid, await CassandraChatRepository.getChatParticipants(cid))));

    await CassandraChatHelper.runBounded(refs, 8, async (ref) => {
      const chatId = String(ref.chat_id), msgId = String(ref.message_id), sortKey = String(ref.sort_key);
      const lookup = await this.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).findOne({ message_id: msgId }, { projection: { quoted_publication_id: 1 } });
      const deletes: Promise<any>[] = [
        this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).deleteOne({ chat_id: chatId, sort_key: sortKey }),
        this.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).deleteOne({ message_id: msgId }),
        CassandraUnreadRepository.deleteForRecipients(participantsByChat.get(chatId) || [], senderId, chatId, msgId),
      ];
      if (lookup?.quoted_publication_id) {
        deletes.push(this.table(CASSANDRA_TABLES.MESSAGES_BY_QUOTED_PUBLICATION).deleteOne({
          quoted_publication_id: String(lookup.quoted_publication_id), message_id: msgId,
        }));
      }
      await Promise.all(deletes);
    });
    await this.table(CASSANDRA_TABLES.MESSAGES_BY_SENDER).deleteMany({ sender_id: senderId });
  }

  public static async syncSenderProfileInMessages(userId: string, username: string, updates: ChatUserSyncPatch): Promise<void> {
    const msgTbl = this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT);
    if (updates.name || updates.icon_url !== undefined || updates.username || updates.role) {
      const refs = await this.table(CASSANDRA_TABLES.MESSAGES_BY_SENDER).find({ sender_id: userId }).toArray();
      await CassandraChatHelper.runBounded(refs, 8, async (ref) => {
        const row = await msgTbl.findOne({ chat_id: String(ref.chat_id), sort_key: String(ref.sort_key) }, { projection: { message_id: 1, sender_json: 1 } });
        if (!row?.message_id) return;
        const sender = CassandraChatHelper.parseJsonSafe<Record<string, any>>(row.sender_json, { id: userId });
        const nextSender = {
          ...sender, ...(updates.name ? { name: updates.name } : {}), ...(updates.username ? { username: updates.username } : {}),
          ...(updates.icon_url !== undefined ? { icon_url: updates.icon_url } : {}), ...(updates.role ? { role: updates.role } : {}),
        };
        await msgTbl.updateOne({ chat_id: String(ref.chat_id), sort_key: String(ref.sort_key) }, { $set: { sender_json: JSON.stringify(nextSender) } });
      });
    }
    if ((updates.name || updates.username) && username) {
      const userChats = await this.table(CASSANDRA_TABLES.USER_CHATS).find({ user_id: userId }).toArray();
      await CassandraChatHelper.runBounded(userChats, 4, async (uc) => {
        const rows = await msgTbl.find({ chat_id: String(uc.chat_id) }).toArray();
        await CassandraChatHelper.runBounded(rows, 6, async (row) => {
          const reply = CassandraChatHelper.parseJsonSafe<Record<string, any> | null>(row.reply_to_json, null);
          if (!reply || reply.sender_username !== username) return;
          const nextReply = { ...reply, ...(updates.name ? { sender_name: updates.name } : {}), ...(updates.username ? { sender_username: updates.username } : {}) };
          await msgTbl.updateOne({ chat_id: String(uc.chat_id), sort_key: String(row.sort_key) }, { $set: { reply_to_json: JSON.stringify(nextReply) } });
        });
      });
    }
  }
}
