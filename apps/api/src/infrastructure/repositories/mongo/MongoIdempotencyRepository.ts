import { CreateIndexesOptions, Db, IndexSpecification } from 'mongodb';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';
import { MongoIdHelper } from './MongoIdHelper.js';

export type IdempotencyState = 'in_progress' | 'succeeded';

export interface IdempotencyDocument {
  key: string;
  user_id: unknown;
  scope: string;
  state: IdempotencyState;
  request_hash: string;
  status_code: number | null;
  response: unknown;
  created_at: Date;
  updated_at: Date;
  expires_at: Date;
}

export type IdempotencyClaimResult<T> =
  | { status: 'claimed' }
  | { status: 'replay'; statusCode: number; response: T }
  | { status: 'in_progress' }
  | { status: 'mismatch' };

const COLLECTION_NAME = 'idempotency_keys';
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

export class MongoIdempotencyRepository {
  private static getCollection() {
    return MongoDatabase.getDb().collection<IdempotencyDocument>(COLLECTION_NAME);
  }

  public static async ensureIndexes(
    db: Db,
    safeCreateIndex: (col: ReturnType<Db['collection']>, spec: IndexSpecification, opts?: CreateIndexesOptions) => Promise<void>
  ): Promise<void> {
    const col = db.collection(COLLECTION_NAME);
    await safeCreateIndex(col, { key: 1, user_id: 1 }, { unique: true });
    await safeCreateIndex(col, { expires_at: 1 }, { expireAfterSeconds: 0 });
  }

  public static async claim<T>(params: {
    key: string;
    userId: string;
    scope: string;
    requestHash: string;
    ttlMs?: number;
  }): Promise<IdempotencyClaimResult<T>> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + (params.ttlMs ?? DEFAULT_TTL_MS));
    const userIdBson = MongoIdHelper.toMongoUuid(params.userId);
    const col = this.getCollection();

    try {
      await col.insertOne({
        key: params.key,
        user_id: userIdBson,
        scope: params.scope,
        state: 'in_progress',
        request_hash: params.requestHash,
        status_code: null,
        response: null,
        created_at: now,
        updated_at: now,
        expires_at: expiresAt,
      });
      return { status: 'claimed' };
    } catch (err: unknown) {
      const code = (err as { code?: number } | null)?.code;
      if (code !== 11000) throw err;
      const existing = await col.findOne({ key: params.key, user_id: userIdBson });
      if (!existing) throw err;
      if (existing.request_hash !== params.requestHash) return { status: 'mismatch' };
      if (existing.state === 'succeeded') {
        return {
          status: 'replay',
          statusCode: typeof existing.status_code === 'number' ? existing.status_code : 201,
          response: existing.response as T,
        };
      }
      return { status: 'in_progress' };
    }
  }

  public static async complete(key: string, userId: string, statusCode: number, response: unknown): Promise<void> {
    const userIdBson = MongoIdHelper.toMongoUuid(userId);
    await this.getCollection().updateOne(
      { key, user_id: userIdBson },
      { $set: { state: 'succeeded', status_code: statusCode, response, updated_at: new Date() } }
    );
  }

  public static async release(key: string, userId: string): Promise<void> {
    const userIdBson = MongoIdHelper.toMongoUuid(userId);
    await this.getCollection().deleteOne({ key, user_id: userIdBson, state: 'in_progress' });
  }
}
