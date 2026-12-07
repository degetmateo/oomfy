import { CreateIndexesOptions, Db, IndexSpecification } from 'mongodb';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';

export type IdempotencyClaimResult<T> =
  | { status: 'claimed' }
  | { status: 'replay'; response: T }
  | { status: 'in_progress' }
  | { status: 'mismatch' };

const COLLECTION_NAME = 'idempotency_keys';
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

export class MongoIdempotencyRepository {
  private static getCollection() {
    return MongoDatabase.getDb().collection<any>(COLLECTION_NAME);
  }

  public static async ensureIndexes(
    db: Db,
    safeCreateIndex: (col: any, spec: IndexSpecification, opts?: CreateIndexesOptions) => Promise<void>
  ): Promise<void> {
    const col = db.collection(COLLECTION_NAME);
    await safeCreateIndex(col, { key: 1, user_id: 1 }, { unique: true });
    await safeCreateIndex(col, { expires_at: 1 }, { expireAfterSeconds: 0 });
  }

  public static async claim<T>(params: {
    key: string;
    userId: string;
    requestHash: string;
    ttlMs?: number;
  }): Promise<IdempotencyClaimResult<T>> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + (params.ttlMs ?? DEFAULT_TTL_MS));
    const col = this.getCollection();

    try {
      await col.insertOne({
        key: params.key,
        user_id: params.userId,
        state: 'in_progress',
        request_hash: params.requestHash,
        response: null,
        created_at: now,
        expires_at: expiresAt,
      });
      return { status: 'claimed' };
    } catch (err: any) {
      if (err?.code !== 11000) throw err;
      const existing = await col.findOne({ key: params.key, user_id: params.userId });
      if (!existing) throw err;
      if (existing.request_hash !== params.requestHash) return { status: 'mismatch' };
      if (existing.state === 'succeeded') return { status: 'replay', response: existing.response as T };
      return { status: 'in_progress' };
    }
  }

  public static async complete(key: string, userId: string, response: unknown): Promise<void> {
    await this.getCollection().updateOne(
      { key, user_id: userId },
      { $set: { state: 'succeeded', response } }
    );
  }

  public static async release(key: string, userId: string): Promise<void> {
    await this.getCollection().deleteOne({ key, user_id: userId, state: 'in_progress' });
  }
}
