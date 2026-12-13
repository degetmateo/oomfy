import { v7 as uuidv7 } from 'uuid';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';
import { MongoIdHelper } from './MongoIdHelper.js';

export interface ThreadUnmentionEntry {
  userId: string;
  username: string;
}

export class MongoThreadUnmentionRepository {
  private static getCollection() {
    return MongoDatabase.getDb().collection<any>('thread_unmentions');
  }

  public static async unmention(
    rootPublicationId: string,
    userId: string,
    username: string
  ): Promise<{ alreadyUnmentioned: boolean }> {
    const id = uuidv7();
    const res = await this.getCollection().updateOne(
      {
        root_publication_id: { $in: MongoIdHelper.idVariants(rootPublicationId) },
        user_id: { $in: MongoIdHelper.idVariants(userId) },
      },
      {
        $setOnInsert: {
          _id: MongoIdHelper.toMongoId(id),
          id,
          root_publication_id: MongoIdHelper.toMongoId(rootPublicationId),
          user_id: MongoIdHelper.toMongoId(userId),
          username,
          created_at: new Date(),
        },
      },
      { upsert: true }
    );
    return { alreadyUnmentioned: res.upsertedCount === 0 };
  }

  public static async findByRootId(rootPublicationId: string): Promise<ThreadUnmentionEntry[]> {
    const docs = await this.getCollection()
      .find(
        { root_publication_id: { $in: MongoIdHelper.idVariants(rootPublicationId) } },
        { projection: { user_id: 1, username: 1 } }
      )
      .toArray();
    return docs
      .map((d) => ({ userId: d.user_id ? String(d.user_id) : '', username: String(d.username || '') }))
      .filter((e) => Boolean(e.userId && e.username));
  }

  public static async findByRootIds(rootPublicationIds: string[]): Promise<Map<string, ThreadUnmentionEntry[]>> {
    const map = new Map<string, ThreadUnmentionEntry[]>();
    if (rootPublicationIds.length === 0) return map;
    const variants = Array.from(new Set(rootPublicationIds.flatMap((id) => MongoIdHelper.idVariants(id))));
    const docs = await this.getCollection()
      .find(
        { root_publication_id: { $in: variants } },
        { projection: { root_publication_id: 1, user_id: 1, username: 1 } }
      )
      .toArray();
    for (const d of docs) {
      const rootKey = (d.root_publication_id ? String(d.root_publication_id) : '').toLowerCase();
      const userId = d.user_id ? String(d.user_id) : '';
      const username = String(d.username || '');
      if (!rootKey || !userId || !username) continue;
      const list = map.get(rootKey) || [];
      list.push({ userId, username });
      map.set(rootKey, list);
    }
    return map;
  }

  public static async syncUsername(userId: string, newUsername: string): Promise<void> {
    await this.getCollection().updateMany(
      { user_id: { $in: MongoIdHelper.idVariants(userId) } },
      { $set: { username: newUsername } }
    );
  }

  public static async findByUserId(userId: string): Promise<any[]> {
    return this.getCollection().find({ user_id: { $in: MongoIdHelper.idVariants(userId) } }).toArray();
  }

  public static async deleteByUserId(userId: string): Promise<void> {
    await this.getCollection().deleteMany({ user_id: { $in: MongoIdHelper.idVariants(userId) } });
  }
}
