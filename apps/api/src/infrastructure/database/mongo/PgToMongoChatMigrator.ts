import { MongoDatabase } from './MongoDatabase.js';
import { PostgresPool } from '../postgres/PostgresPool.js';
import { MongoIdHelper } from '../../repositories/mongo/MongoIdHelper.js';

const MIGRATION_NAME = '005_pg_chats_to_mongo_split';

export class PgToMongoChatMigrator {
  public static async run(): Promise<number> {
    const pool = PostgresPool.getInstance();
    const tblRes = await pool.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('chat', 'participant', 'message')`
    );
    const tables = new Set<string>(tblRes.rows.map((r: any) => String(r.table_name)));
    if (!tables.has('chat') || !tables.has('participant') || !tables.has('message')) return 0;

    const [chatsRes, partsRes, msgsRes] = await Promise.all([
      pool.query('SELECT id, type, created_at FROM chat'),
      pool.query('SELECT p.chat_id, p.user_id, m.username FROM participant p LEFT JOIN members m ON m.id = p.user_id'),
      pool.query('SELECT m.id, m.chat_id, m.sender_id, m.content, m.created_at, m.updated_at, m.status, u.username FROM message m LEFT JOIN members u ON u.id = m.sender_id ORDER BY m.created_at ASC'),
    ]);

    const db = MongoDatabase.getDb();
    const membersMap = new Map<string, { name: string; icon_url: string | null }>();
    const memberDocs = await db.collection<any>('members').find({}, { projection: { _id: 1, id: 1, username: 1, name: 1, icon_url: 1, 'icon.url': 1 } }).toArray();
    for (const m of memberDocs) {
      membersMap.set(String(m._id || m.id), { name: m.name || m.username || 'Usuario', icon_url: m.icon?.url || m.icon_url || null });
    }

    const partsByChat = new Map<string, any[]>();
    for (const p of partsRes.rows) {
      const cid = String(p.chat_id);
      const arr = partsByChat.get(cid) || [];
      arr.push(p);
      partsByChat.set(cid, arr);
    }

    const lastMsgByChat = new Map<string, any>();
    let migrated = 0;
    for (const msg of msgsRes.rows) {
      const msgId = String(msg.id);
      const chatId = String(msg.chat_id);
      const senderId = String(msg.sender_id);
      const profile = membersMap.get(senderId);
      const username = msg.username || 'usuario';
      const createdAt = msg.created_at ? new Date(msg.created_at).toISOString() : new Date().toISOString();
      const updatedAt = msg.updated_at ? new Date(msg.updated_at).toISOString() : createdAt;
      const senderUuid = MongoIdHelper.toMongoId(senderId);

      await db.collection('messages').updateOne(
        MongoIdHelper.idFilter(msgId) as any,
        {
          $setOnInsert: {
            _id: MongoIdHelper.toMongoId(msgId), id: msgId, chat_id: MongoIdHelper.toMongoId(chatId),
            sender_id: senderUuid,
            sender: { _id: senderUuid, id: senderId, username, name: profile?.name || username, icon_url: profile?.icon_url || null },
            content: msg.content || '', reply_to: null, reply_to_id: null, media_urls: [], gif_url: null,
            embeds: [], quoted_publication: null, status: msg.status || 'sent', created_at: createdAt, updated_at: updatedAt,
          },
        },
        { upsert: true }
      );
      lastMsgByChat.set(chatId, { id: msgId, content: msg.content || '', sender_id: senderUuid, created_at: createdAt });
      migrated++;
    }

    for (const chat of chatsRes.rows) {
      const chatId = String(chat.id);
      const rawParts = partsByChat.get(chatId) || [];
      const createdAt = chat.created_at ? new Date(chat.created_at).toISOString() : new Date().toISOString();
      const lastMessage = lastMsgByChat.get(chatId) || null;

      await db.collection('chats').updateOne(
        MongoIdHelper.idFilter(chatId) as any,
        {
          $setOnInsert: {
            _id: MongoIdHelper.toMongoId(chatId), id: chatId, type: chat.type === 'group' ? 'group' : 'private',
            participant_ids: rawParts.map((p) => MongoIdHelper.toMongoId(String(p.user_id))),
            participants: rawParts.map((p) => {
              const uid = String(p.user_id);
              const prof = membersMap.get(uid);
              const uname = p.username || 'usuario';
              return { id: uid, user_id: MongoIdHelper.toMongoId(uid), username: uname, name: prof?.name || uname, icon_url: prof?.icon_url || null };
            }),
            last_message: lastMessage, created_at: createdAt, updated_at: lastMessage?.created_at || createdAt,
          },
        },
        { upsert: true }
      );
      migrated++;
    }

    await db.collection('mongo_migrations').updateOne(
      { name: MIGRATION_NAME },
      { $set: { applied_at: new Date(), chats_count: chatsRes.rows.length, messages_count: msgsRes.rows.length } },
      { upsert: true }
    );
    return migrated;
  }
}
