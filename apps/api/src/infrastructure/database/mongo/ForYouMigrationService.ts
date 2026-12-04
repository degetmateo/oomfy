import { Collection, CreateIndexesOptions, Db, IndexSpecification } from 'mongodb';
import { v7 as uuidv7 } from 'uuid';
import { MongoIdHelper } from '../../repositories/mongo/MongoIdHelper.js';
import { DEFAULT_TOPIC_CATALOG } from './TopicCatalogData.js';
import { PublicationTopicClassifier } from '../../../services/topics/PublicationTopicClassifier.js';

type SafeCreateIndexFn = (
  col: Collection,
  spec: IndexSpecification,
  options?: CreateIndexesOptions
) => Promise<void>;

const BACKFILL_MIGRATION_NAME = '001_for_you_topics_and_views';

export class ForYouMigrationService {
  public static async ensureIndexes(db: Db, safeCreateIndex: SafeCreateIndexFn): Promise<void> {
    const publications = db.collection('publications');
    await safeCreateIndex(publications, { 'topics.slug': 1, created_at: -1 });
    await safeCreateIndex(publications, { 'author.id': 1, type: 1, created_at: -1 });

    const upvotes = db.collection('upvotes');
    await safeCreateIndex(upvotes, { user_id: 1, created_at: -1 });

    const topics = db.collection('topics');
    await safeCreateIndex(topics, { slug: 1 }, { unique: true });
    await safeCreateIndex(topics, { is_active: 1, name: 1 });

    const topicAffinity = db.collection('user_topic_affinity');
    await safeCreateIndex(topicAffinity, { user_id: 1, topic_id: 1 }, { unique: true });
    await safeCreateIndex(topicAffinity, { user_id: 1, score: -1 });

    const authorAffinity = db.collection('user_author_affinity');
    await safeCreateIndex(authorAffinity, { user_id: 1, author_id: 1 }, { unique: true });
    await safeCreateIndex(authorAffinity, { user_id: 1, score: -1 });

    const migrations = db.collection('mongo_migrations');
    await safeCreateIndex(migrations, { name: 1 }, { unique: true });
  }

  public static async ensureDefaultTopics(db: Db): Promise<void> {
    const topicsCol = db.collection('topics');
    const now = new Date();
    for (const item of DEFAULT_TOPIC_CATALOG) {
      const idVal = uuidv7();
      await topicsCol.updateOne(
        { slug: item.slug },
        {
          $setOnInsert: {
            _id: MongoIdHelper.toMongoId(idVal),
            id: idVal,
            slug: item.slug,
            name: item.name,
            keywords: item.keywords,
            is_active: true,
            created_at: now,
          },
        },
        { upsert: true }
      );
    }
  }

  public static async runVersionedBackfill(db: Db): Promise<void> {
    const migrations = db.collection('mongo_migrations');
    const existing = await migrations.findOne({ name: BACKFILL_MIGRATION_NAME });
    if (existing) return;

    const publications = db.collection('publications');
    await publications.updateMany({ views_count: { $exists: false } }, { $set: { views_count: 0 } });

    const catalogDocs = await db.collection('topics').find({ is_active: true }).toArray();
    const catalog = catalogDocs.map((d: any) => ({
      id: d._id ? d._id.toString() : String(d.id),
      slug: String(d.slug),
      keywords: Array.isArray(d.keywords) ? d.keywords : [],
    }));

    const cursor = publications.find(
      { topics: { $exists: false } },
      { projection: { _id: 1, content: 1, embeds: 1 }, batchSize: 200 }
    );
    let batch: Array<{ updateOne: { filter: any; update: any } }> = [];
    for await (const doc of cursor) {
      const classified = PublicationTopicClassifier.classify(doc.content, doc.embeds, catalog);
      const topics = classified.map((t) => ({
        topic_id: t.topic_id ? MongoIdHelper.toMongoId(t.topic_id) : '',
        slug: t.slug,
        confidence: t.confidence,
      }));
      batch.push({ updateOne: { filter: { _id: doc._id }, update: { $set: { topics } } } });
      if (batch.length >= 200) {
        await publications.bulkWrite(batch, { ordered: false });
        batch = [];
      }
    }
    if (batch.length > 0) {
      await publications.bulkWrite(batch, { ordered: false });
    }

    await migrations.insertOne({ name: BACKFILL_MIGRATION_NAME, applied_at: new Date() });
  }
}
