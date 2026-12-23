import { MongoDatabase } from '../mongo/MongoDatabase.js';
import { CassandraDatabase } from './CassandraDatabase.js';
import { CASSANDRA_TABLES } from './CassandraSchemas.js';
import { ChatLastMessage } from '../../repositories/chat/ChatRepositoryTypes.js';
import { CassandraChatHelper } from '../../repositories/cassandra/CassandraChatHelper.js';
import { CassandraChatRepository } from '../../repositories/cassandra/CassandraChatRepository.js';

const MIGRATION_NAME = '008_reconcile_cassandra_chat_last_messages';

function buildSnippetFromRow(row: Record<string, any>): string {
  if (typeof row.content === 'string' && row.content.trim()) return row.content;
  if (row.quoted_publication_json) return 'Compartió una publicación';
  if (row.gif_url) return 'GIF';
  if (Array.isArray(row.media_urls) && row.media_urls.length > 0) return 'Imagen';
  const embeds = CassandraChatHelper.parseJsonSafe<any[]>(row.embeds_json, []);
  if (Array.isArray(embeds) && embeds.some((e) => e?.type === 'video')) return 'Video';
  return 'Mensaje';
}

function rowNeedsRepair(row: Record<string, any> | null, expectedId: string, expectedMs: number): boolean {
  if (!row) return true;
  const currentLast = CassandraChatHelper.parseJsonSafe<ChatLastMessage | null>(row.last_message_json, null);
  if (!currentLast || String(currentLast.id) !== expectedId) return true;
  const updatedMs = Date.parse(CassandraChatHelper.toIsoString(row.updated_at));
  return !Number.isFinite(updatedMs) || updatedMs < expectedMs;
}

export class CassandraChatLastMessageReconciler {
  private static table(name: string) {
    return CassandraDatabase.getDb().table<Record<string, any>>(name);
  }

  public static async run(options: { force?: boolean } = {}): Promise<{ checked: number; repaired: number; skipped?: boolean }> {
    const mongoDb = MongoDatabase.getDb();
    if (!options.force) {
      const alreadyApplied = await mongoDb.collection('mongo_migrations').findOne({ name: MIGRATION_NAME });
      if (alreadyApplied) return { checked: 0, repaired: 0, skipped: true };
    }

    const chats: Record<string, any>[] = [];
    for await (const row of this.table(CASSANDRA_TABLES.CHATS).find({})) {
      if (row?.chat_id) chats.push(row);
    }

    let repaired = 0;
    await CassandraChatHelper.runBounded(chats, 6, async (chatRow) => {
      const chatId = String(chatRow.chat_id);
      const latestMsg = await this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).findOne({ chat_id: chatId });
      if (!latestMsg?.message_id) return;

      const createdAtIso = CassandraChatHelper.toIsoString(latestMsg.created_at);
      const latestMs = Date.parse(createdAtIso);
      const nextLast: ChatLastMessage = {
        id: String(latestMsg.message_id),
        content: buildSnippetFromRow(latestMsg),
        sender_id: String(latestMsg.sender_id),
        created_at: createdAtIso,
      };
      const pids = Array.isArray(chatRow.participant_ids) ? chatRow.participant_ids.map(String) : [];

      let needsRepair = rowNeedsRepair(chatRow, nextLast.id, latestMs);
      if (!needsRepair && pids.length > 0) {
        const userChatRows = await Promise.all(
          pids.map((pid) =>
            this.table(CASSANDRA_TABLES.USER_CHATS).findOne(
              { user_id: pid, chat_id: chatId },
              { projection: { last_message_json: 1, updated_at: 1 } }
            )
          )
        );
        needsRepair = userChatRows.some((uc) => rowNeedsRepair(uc, nextLast.id, latestMs));
      }

      if (needsRepair) {
        await CassandraChatRepository.updateLastMessage(chatId, nextLast, pids);
        repaired += 1;
      }
    });

    await mongoDb.collection('mongo_migrations').updateOne(
      { name: MIGRATION_NAME },
      { $set: { applied_at: new Date(), chats_checked: chats.length, chats_repaired: repaired } },
      { upsert: true }
    );

    return { checked: chats.length, repaired };
  }
}
