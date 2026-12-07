import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { CassandraChatMaintenanceRepository } from '../../infrastructure/repositories/cassandra/CassandraChatMaintenanceRepository.js';
import { CassandraMessageMaintenanceRepository } from '../../infrastructure/repositories/cassandra/CassandraMessageMaintenanceRepository.js';

export class ChatAndAuxSyncRepository {
  public static async updateChatsAndMessages(
    userId: string,
    username: string,
    userUpdates: { name?: string; icon_url?: string | null; username?: string; role?: string }
  ): Promise<void> {
    await Promise.all([
      CassandraChatMaintenanceRepository.syncUserProfileInChats(userId, username, userUpdates),
      CassandraMessageMaintenanceRepository.syncSenderProfileInMessages(userId, username, userUpdates),
    ]);
  }

  public static async updateAuxCollections(variants: any[], oldUsername: string, newUsername: string): Promise<void> {
    const db = MongoDatabase.getDb();
    await Promise.all([
      db.collection('reports').updateMany(
        { $or: [{ reporter_id: { $in: variants } }, { reporter_username: oldUsername }] },
        { $set: { reporter_username: newUsername } }
      ),
      db.collection('reports').updateMany(
        { target_username: oldUsername },
        { $set: { target_username: newUsername } }
      ),
      db.collection('emotes').updateMany(
        { $or: [{ creator_id: { $in: variants } }, { creator_username: oldUsername }] },
        { $set: { creator_username: newUsername } }
      ),
      db.collection('push_subscriptions').updateMany(
        { $or: [{ user_id: { $in: variants } }, { username: oldUsername }] },
        { $set: { username: newUsername } }
      ),
    ]);
  }
}
