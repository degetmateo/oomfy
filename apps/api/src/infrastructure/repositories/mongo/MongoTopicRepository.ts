import { Topic } from '@oomfy/shared';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';
import { TopicCatalogEntry } from '../../../services/topics/PublicationTopicClassifier.js';

export interface ActiveTopicRecord extends Topic, TopicCatalogEntry {}

const CATALOG_TTL_MS = 5 * 60 * 1000;

export class MongoTopicRepository {
  private static cachedCatalog: ActiveTopicRecord[] | null = null;
  private static cachedAt = 0;

  private static getCollection() {
    return MongoDatabase.getDb().collection<any>('topics');
  }

  public static clearCache(): void {
    this.cachedCatalog = null;
    this.cachedAt = 0;
  }

  private static toRecord(doc: any): ActiveTopicRecord {
    return {
      id: doc._id ? doc._id.toString() : String(doc.id),
      slug: String(doc.slug),
      name: String(doc.name),
      is_active: doc.is_active !== false,
      keywords: Array.isArray(doc.keywords) ? doc.keywords.map(String) : [],
    };
  }

  public static async listActive(): Promise<ActiveTopicRecord[]> {
    if (this.cachedCatalog && Date.now() - this.cachedAt < CATALOG_TTL_MS) {
      return this.cachedCatalog;
    }
    const docs = await this.getCollection()
      .find({ is_active: true })
      .sort({ name: 1 })
      .toArray();
    const mapped = docs.map(this.toRecord);
    if (mapped.length > 0) {
      this.cachedCatalog = mapped;
      this.cachedAt = Date.now();
    }
    return mapped;
  }

  public static async findBySlugs(slugs: string[]): Promise<ActiveTopicRecord[]> {
    const clean = Array.from(new Set(slugs.map((s) => s.trim().toLowerCase()).filter(Boolean)));
    if (clean.length === 0) return [];
    const docs = await this.getCollection()
      .find({ slug: { $in: clean }, is_active: true })
      .toArray();
    return docs.map(this.toRecord);
  }
}
