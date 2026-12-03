import { v7 as uuidv7 } from 'uuid';
import { UserTopicAffinity } from '@oomfy/shared';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';
import { MongoIdHelper } from './MongoIdHelper.js';

export class MongoAffinityRepository {
  private static topicCol() {
    return MongoDatabase.getDb().collection<any>('user_topic_affinity');
  }

  private static authorCol() {
    return MongoDatabase.getDb().collection<any>('user_author_affinity');
  }

  private static toDomainTopic(doc: any): UserTopicAffinity {
    return {
      topic_id: doc.topic_id ? doc.topic_id.toString() : '',
      topic_slug: String(doc.topic_slug || ''),
      score: typeof doc.score === 'number' ? doc.score : 0,
      last_interaction_at: doc.last_interaction_at
        ? new Date(doc.last_interaction_at).toISOString()
        : new Date().toISOString(),
    };
  }

  public static async getTopTopics(userId: string, limit = 5): Promise<UserTopicAffinity[]> {
    const docs = await this.topicCol()
      .find({ user_id: { $in: MongoIdHelper.idVariants(userId) }, score: { $gt: 0 } })
      .sort({ score: -1 })
      .limit(limit)
      .toArray();
    return docs.map(this.toDomainTopic);
  }

  public static async getAllTopics(userId: string): Promise<UserTopicAffinity[]> {
    const docs = await this.topicCol()
      .find({ user_id: { $in: MongoIdHelper.idVariants(userId) } })
      .sort({ score: -1 })
      .toArray();
    return docs.map(this.toDomainTopic);
  }

  public static async getAuthorAffinities(userId: string, limit = 100): Promise<Map<string, number>> {
    const docs = await this.authorCol()
      .find({ user_id: { $in: MongoIdHelper.idVariants(userId) } })
      .sort({ score: -1 })
      .limit(limit)
      .toArray();
    const map = new Map<string, number>();
    for (const d of docs) {
      if (d.author_id && typeof d.score === 'number') map.set(d.author_id.toString(), d.score);
    }
    return map;
  }

  public static async incrementTopicAffinity(userId: string, topicId: string, topicSlug: string, delta: number): Promise<void> {
    if (!userId || !topicId || !delta) return;
    const idVal = uuidv7();
    await this.topicCol().updateOne(
      { user_id: { $in: MongoIdHelper.idVariants(userId) }, topic_id: { $in: MongoIdHelper.idVariants(topicId) } },
      {
        $inc: { score: delta },
        $set: { topic_slug: topicSlug, last_interaction_at: new Date() },
        $setOnInsert: { _id: MongoIdHelper.toMongoId(idVal), user_id: MongoIdHelper.toMongoId(userId), topic_id: MongoIdHelper.toMongoId(topicId) },
      },
      { upsert: true }
    );
  }

  public static async incrementAuthorAffinity(userId: string, authorId: string, delta: number): Promise<void> {
    if (!userId || !authorId || userId === authorId || !delta) return;
    const idVal = uuidv7();
    await this.authorCol().updateOne(
      { user_id: { $in: MongoIdHelper.idVariants(userId) }, author_id: { $in: MongoIdHelper.idVariants(authorId) } },
      {
        $inc: { score: delta },
        $set: { last_interaction_at: new Date() },
        $setOnInsert: { _id: MongoIdHelper.toMongoId(idVal), user_id: MongoIdHelper.toMongoId(userId), author_id: MongoIdHelper.toMongoId(authorId) },
      },
      { upsert: true }
    );
  }

  public static async seedOnboardingTopics(userId: string, topics: Array<{ id: string; slug: string }>, baseScore = 5.0): Promise<void> {
    const now = new Date();
    const userVariants = MongoIdHelper.idVariants(userId);
    for (const t of topics) {
      const idVal = uuidv7();
      await this.topicCol().updateOne(
        { user_id: { $in: userVariants }, topic_id: { $in: MongoIdHelper.idVariants(t.id) } },
        {
          $max: { score: baseScore },
          $set: { topic_slug: t.slug, last_interaction_at: now },
          $setOnInsert: { _id: MongoIdHelper.toMongoId(idVal), user_id: MongoIdHelper.toMongoId(userId), topic_id: MongoIdHelper.toMongoId(t.id) },
        },
        { upsert: true }
      );
    }
  }

  public static async deleteByUserId(userId: string): Promise<void> {
    const variants = MongoIdHelper.idVariants(userId);
    await Promise.all([
      this.topicCol().deleteMany({ user_id: { $in: variants } }),
      this.authorCol().deleteMany({ $or: [{ user_id: { $in: variants } }, { author_id: { $in: variants } }] }),
    ]);
  }
}
