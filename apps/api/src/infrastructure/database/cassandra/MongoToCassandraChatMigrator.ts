import { MongoDatabase } from '../mongo/MongoDatabase.js';
import { CassandraDatabase } from './CassandraDatabase.js';
import { CASSANDRA_TABLES } from './CassandraSchemas.js';
import { ChatParticipant } from '../../repositories/chat/ChatRepositoryTypes.js';
import { CassandraChatHelper } from '../../repositories/cassandra/CassandraChatHelper.js';
import { CassandraChatMapper } from '../../repositories/cassandra/CassandraChatMapper.js';
import { CassandraUnreadRepository } from '../../repositories/cassandra/CassandraUnreadRepository.js';

const MIGRATION_NAME = '007_mongo_chats_messages_to_cassandra';

export class MongoToCassandraChatMigrator {
  private static table(name: string) {
    return CassandraDatabase.getDb().table<Record<string, any>>(name);
  }

  public static async run(): Promise<{ chats: number; messages: number; unreadEntries: number; skipped?: boolean }> {
    const db = MongoDatabase.getDb();
    const alreadyApplied = await db.collection('mongo_migrations').findOne({ name: MIGRATION_NAME });
    if (alreadyApplied) {
      return { chats: 0, messages: 0, unreadEntries: 0, skipped: true };
    }

    const [mongoChats, mongoMessages] = await Promise.all([
      db.collection<any>('chats').find({}).toArray(),
      db.collection<any>('messages').find({}).toArray(),
    ]);

    const participantsByChat = new Map<string, string[]>();
    await CassandraChatHelper.runBounded(mongoChats, 6, async (doc) => {
      const chatId = String(doc.id || doc._id);
      const type = doc.type === 'group' ? 'group' : 'private';
      const participants: ChatParticipant[] = (Array.isArray(doc.participants) ? doc.participants : []).map((p: any) => ({
        id: String(p.id || p.user_id), user_id: String(p.user_id || p.id),
        username: String(p.username || 'usuario'), name: String(p.name || p.username || 'Usuario'), icon_url: p.icon_url ?? null,
      }));
      const pids = Array.from(new Set([
        ...(Array.isArray(doc.participant_ids) ? doc.participant_ids.map(String) : []), ...participants.map((p) => p.id),
      ].filter(Boolean)));
      participantsByChat.set(chatId, pids);
      const existingChat = await this.table(CASSANDRA_TABLES.CHATS).findOne(
        { chat_id: chatId },
        { projection: { chat_id: 1 } }
      );
      if (existingChat?.chat_id) return;
      const lastMsg = doc.last_message ? {
        id: String(doc.last_message.id), content: String(doc.last_message.content || ''),
        sender_id: String(doc.last_message.sender_id), created_at: CassandraChatHelper.toIsoString(doc.last_message.created_at),
      } : null;
      const createdAt = new Date(CassandraChatHelper.toIsoString(doc.created_at));
      const updatedAt = new Date(CassandraChatHelper.toIsoString(doc.updated_at || doc.created_at));
      const participantsJson = JSON.stringify(participants), lastJson = lastMsg ? JSON.stringify(lastMsg) : null;
      const writes: Promise<any>[] = [
        this.table(CASSANDRA_TABLES.CHATS).insertOne({ chat_id: chatId, type, participant_ids: pids, participants_json: participantsJson, last_message_json: lastJson, created_at: createdAt, updated_at: updatedAt }),
        ...pids.map((uid) => this.table(CASSANDRA_TABLES.USER_CHATS).insertOne({ user_id: uid, chat_id: chatId, type, participant_ids: pids, participants_json: participantsJson, last_message_json: lastJson, created_at: createdAt, updated_at: updatedAt })),
      ];
      if (type === 'private' && pids.length === 2) {
        writes.push(this.table(CASSANDRA_TABLES.PRIVATE_CHAT_PAIRS).insertOne({ pair_key: CassandraChatHelper.buildPrivatePairKey(pids[0], pids[1]), chat_id: chatId, created_at: createdAt }));
      }
      await Promise.all(writes);
    });

    let unreadEntries = 0;
    await CassandraChatHelper.runBounded(mongoMessages, 8, async (doc) => {
      const msgId = String(doc.id || doc._id), chatId = String(doc.chat_id);
      const senderId = String(doc.sender_id || doc.sender?.id || doc.sender?._id || '');
      const existing = await this.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).findOne({ message_id: msgId }, { projection: { message_id: 1 } });
      const built = CassandraChatMapper.buildMessagePersistence({
        id: msgId, chat_id: chatId, sender_id: senderId,
        sender: { id: senderId, username: String(doc.sender?.username || 'usuario'), name: String(doc.sender?.name || doc.sender?.username || 'Usuario'), icon_url: doc.sender?.icon_url ?? null, ...(doc.sender?.role ? { role: doc.sender.role } : {}) },
        content: typeof doc.content === 'string' ? doc.content : '',
        reply_to: doc.reply_to ? { id: String(doc.reply_to.id), content: String(doc.reply_to.content || ''), sender_username: String(doc.reply_to.sender_username || 'usuario'), ...(doc.reply_to.sender_name ? { sender_name: String(doc.reply_to.sender_name) } : {}) } : null,
        reply_to_id: doc.reply_to_id ? String(doc.reply_to_id) : null,
        media_urls: Array.isArray(doc.media_urls) ? doc.media_urls.map(String) : [],
        media_meta: Array.isArray(doc.media_meta) ? doc.media_meta : [],
        gif_url: doc.gif_url ? String(doc.gif_url) : null, embeds: Array.isArray(doc.embeds) ? doc.embeds : [],
        quoted_publication: doc.quoted_publication || null,
        status: doc.status === 'seen' || doc.status === 'read' ? 'seen' : 'sent',
        created_at: CassandraChatHelper.toIsoString(doc.created_at), updated_at: CassandraChatHelper.toIsoString(doc.updated_at || doc.created_at),
      });
      const writes: Promise<any>[] = [
        this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).insertOne(built.byChatRow),
        this.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).insertOne({ message_id: msgId, chat_id: chatId, sort_key: built.sortKey, sender_id: senderId, quoted_publication_id: built.quotedPubId, created_at: built.nowDate }),
        this.table(CASSANDRA_TABLES.MESSAGES_BY_SENDER).insertOne({ sender_id: senderId, sort_key: built.sortKey, message_id: msgId, chat_id: chatId, created_at: built.nowDate }),
      ];
      if (built.quotedPubId) {
        writes.push(this.table(CASSANDRA_TABLES.MESSAGES_BY_QUOTED_PUBLICATION).insertOne({ quoted_publication_id: built.quotedPubId, message_id: msgId, chat_id: chatId, sort_key: built.sortKey }));
      }
      if (!existing && built.status === 'sent') {
        const pids = participantsByChat.get(chatId) || [];
        unreadEntries += pids.filter((p) => p && p !== senderId).length;
        writes.push(CassandraUnreadRepository.insertForRecipients(pids, senderId, chatId, msgId, built.sortKey, built.nowDate));
      }
      await Promise.all(writes);
    });

    await db.collection('mongo_migrations').updateOne(
      { name: MIGRATION_NAME },
      { $set: { applied_at: new Date(), chats_count: mongoChats.length, messages_count: mongoMessages.length, unread_entries_seeded: unreadEntries } },
      { upsert: true }
    );
    return { chats: mongoChats.length, messages: mongoMessages.length, unreadEntries };
  }

  public static async verify() {
    const db = MongoDatabase.getDb();
    const [mongoChats, mongoMessages] = await Promise.all([
      db.collection<any>('chats').find({}, { projection: { _id: 1, id: 1 } }).toArray(),
      db.collection<any>('messages').find({}, { projection: { _id: 1, id: 1 } }).toArray(),
    ]);
    let cassandraChats = 0, cassandraMessages = 0;
    await CassandraChatHelper.runBounded(mongoChats, 8, async (c) => {
      if (await this.table(CASSANDRA_TABLES.CHATS).findOne({ chat_id: String(c.id || c._id) }, { projection: { chat_id: 1 } })) cassandraChats += 1;
    });
    await CassandraChatHelper.runBounded(mongoMessages, 8, async (m) => {
      if (await this.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).findOne({ message_id: String(m.id || m._id) }, { projection: { message_id: 1 } })) cassandraMessages += 1;
    });
    return {
      mongoChats: mongoChats.length, mongoMessages: mongoMessages.length,
      cassandraChats, cassandraMessages,
      matched: cassandraChats === mongoChats.length && cassandraMessages === mongoMessages.length,
    };
  }
}
