import { CassandraDatabase } from '../../database/cassandra/CassandraDatabase.js';
import { CASSANDRA_TABLES } from '../../database/cassandra/CassandraSchemas.js';
import { CassandraChatHelper } from './CassandraChatHelper.js';

export class CassandraUnreadRepository {
  private static table(name: string) {
    return CassandraDatabase.getDb().table<Record<string, any>>(name);
  }

  public static async insertForRecipients(
    participantIds: string[],
    senderId: string,
    chatId: string,
    messageId: string,
    sortKey: string,
    createdAt: Date
  ): Promise<void> {
    const recipients = participantIds.filter((pid) => pid && pid !== senderId);
    if (recipients.length === 0) return;
    const tbl = this.table(CASSANDRA_TABLES.UNREAD_MESSAGES_BY_USER);
    await Promise.all(
      recipients.map((uid) =>
        tbl.insertOne({ user_id: uid, chat_id: chatId, message_id: messageId, sort_key: sortKey, created_at: createdAt })
      )
    );
  }

  public static async deleteForRecipients(participantIds: string[], senderId: string, chatId: string, messageId: string): Promise<void> {
    const recipients = participantIds.filter((pid) => pid && pid !== senderId);
    if (recipients.length === 0) return;
    const tbl = this.table(CASSANDRA_TABLES.UNREAD_MESSAGES_BY_USER);
    await Promise.all(recipients.map((uid) => tbl.deleteOne({ user_id: uid, chat_id: chatId, message_id: messageId })));
  }

  public static async countUnreadMessages(userId: string): Promise<number> {
    let count = 0;
    const cursor = this.table(CASSANDRA_TABLES.UNREAD_MESSAGES_BY_USER).find(
      { user_id: userId },
      { projection: { message_id: 1 } }
    );
    for await (const row of cursor) {
      if (row?.message_id) count += 1;
    }
    return count;
  }

  public static async countUnreadByChat(userId: string): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    const cursor = this.table(CASSANDRA_TABLES.UNREAD_MESSAGES_BY_USER).find(
      { user_id: userId },
      { projection: { chat_id: 1, message_id: 1 } }
    );
    for await (const row of cursor) {
      if (!row?.chat_id || !row?.message_id) continue;
      const cid = String(row.chat_id);
      counts.set(cid, (counts.get(cid) ?? 0) + 1);
    }
    return counts;
  }

  public static async markChatMessagesAsRead(chatId: string, userId: string): Promise<void> {
    const unreadTbl = this.table(CASSANDRA_TABLES.UNREAD_MESSAGES_BY_USER);
    const unreadRows = await unreadTbl.find({ user_id: userId, chat_id: chatId }).toArray();
    if (unreadRows.length === 0) return;

    const nowDate = new Date();
    const msgTbl = this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT);
    await Promise.all([
      unreadTbl.deleteMany({ user_id: userId, chat_id: chatId }),
      CassandraChatHelper.runBounded(unreadRows, 8, async (row) => {
        if (!row?.sort_key) return;
        const exists = await msgTbl.findOne(
          { chat_id: chatId, sort_key: String(row.sort_key) },
          { projection: { message_id: 1 } }
        );
        if (exists?.message_id) {
          await msgTbl.updateOne({ chat_id: chatId, sort_key: String(row.sort_key) }, { $set: { status: 'seen', updated_at: nowDate } });
        }
      }),
    ]);
  }
}
