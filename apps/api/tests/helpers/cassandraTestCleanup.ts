import { CassandraDatabase } from '../../src/infrastructure/database/cassandra/CassandraDatabase.js';
import { CASSANDRA_TABLES } from '../../src/infrastructure/database/cassandra/CassandraSchemas.js';
import { CassandraChatHelper } from '../../src/infrastructure/repositories/cassandra/CassandraChatHelper.js';

export async function deleteMessageCascade(messageId: string): Promise<void> {
  const db = CassandraDatabase.getDb();
  const lookupTbl = db.table<Record<string, any>>(CASSANDRA_TABLES.MESSAGE_LOOKUP);
  const lookup = await lookupTbl.findOne({ message_id: messageId });
  if (!lookup?.chat_id || !lookup?.sort_key) return;

  const chatId = String(lookup.chat_id);
  const sortKey = String(lookup.sort_key);
  const senderId = String(lookup.sender_id || '');
  const chatRow = await db.table<Record<string, any>>(CASSANDRA_TABLES.CHATS).findOne({ chat_id: chatId });
  const pids: string[] = Array.isArray(chatRow?.participant_ids) ? chatRow.participant_ids.map(String) : [];

  await Promise.all([
    db.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).deleteOne({ chat_id: chatId, sort_key: sortKey }),
    lookupTbl.deleteOne({ message_id: messageId }),
    senderId ? db.table(CASSANDRA_TABLES.MESSAGES_BY_SENDER).deleteOne({ sender_id: senderId, sort_key: sortKey }) : Promise.resolve(),
    lookup.quoted_publication_id
      ? db.table(CASSANDRA_TABLES.MESSAGES_BY_QUOTED_PUBLICATION).deleteOne({
          quoted_publication_id: String(lookup.quoted_publication_id), message_id: messageId,
        })
      : Promise.resolve(),
    ...pids.filter((p) => p !== senderId).map((uid) =>
      db.table(CASSANDRA_TABLES.UNREAD_MESSAGES_BY_USER).deleteOne({ user_id: uid, chat_id: chatId, message_id: messageId })
    ),
  ]);
}

export async function deleteChatCascade(chatId: string, participantIds: string[] = []): Promise<void> {
  const db = CassandraDatabase.getDb();
  const chatRow = await db.table<Record<string, any>>(CASSANDRA_TABLES.CHATS).findOne({ chat_id: chatId });
  const pids = Array.from(new Set([
    ...participantIds,
    ...(Array.isArray(chatRow?.participant_ids) ? chatRow.participant_ids.map(String) : []),
  ].filter(Boolean)));
  const msgs = await db.table<Record<string, any>>(CASSANDRA_TABLES.MESSAGES_BY_CHAT).find({ chat_id: chatId }).toArray();

  await Promise.all([
    db.table(CASSANDRA_TABLES.CHATS).deleteOne({ chat_id: chatId }),
    db.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).deleteMany({ chat_id: chatId }),
    ...(pids.length === 2
      ? [db.table(CASSANDRA_TABLES.PRIVATE_CHAT_PAIRS).deleteOne({
          pair_key: CassandraChatHelper.buildPrivatePairKey(pids[0], pids[1]),
        })]
      : []),
    ...pids.flatMap((uid) => [
      db.table(CASSANDRA_TABLES.USER_CHATS).deleteOne({ user_id: uid, chat_id: chatId }),
      db.table(CASSANDRA_TABLES.UNREAD_MESSAGES_BY_USER).deleteMany({ user_id: uid, chat_id: chatId }),
    ]),
    ...msgs.flatMap((m) => [
      db.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).deleteOne({ message_id: String(m.message_id) }),
      db.table(CASSANDRA_TABLES.MESSAGES_BY_SENDER).deleteOne({ sender_id: String(m.sender_id), sort_key: String(m.sort_key) }),
      ...(m.quoted_publication_id
        ? [db.table(CASSANDRA_TABLES.MESSAGES_BY_QUOTED_PUBLICATION).deleteOne({
            quoted_publication_id: String(m.quoted_publication_id), message_id: String(m.message_id),
          })]
        : []),
    ]),
  ]);
}
