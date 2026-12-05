import { Collection, CreateIndexesOptions, Db, IndexSpecification } from 'mongodb';
import { v7 as uuidv7 } from 'uuid';
import { MediaMigrationKind, MediaMigrationStatus } from '@oomfy/shared';
import { Environment } from '../../../config/Environment.js';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';
import { MongoIdHelper } from './MongoIdHelper.js';

export interface MediaMigrationJobDoc {
  _id: any;
  id: string;
  kind: MediaMigrationKind;
  entity_id: any;
  status: MediaMigrationStatus;
  cloudinary_public_id: string;
  cloudinary_url: string;
  size_bytes: number;
  imgbb_url: string | null;
  imgbb_delete_url: string | null;
  imgbb_id: string | null;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  locked_until: Date | null;
  next_attempt_at: Date | null;
  migrated_at: Date | null;
  cloudinary_delete_after: Date | null;
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export class MongoMediaMigrationRepository {
  public static getCollection() {
    return MongoDatabase.getDb().collection<MediaMigrationJobDoc>('media_migration_jobs');
  }

  public static async ensureIndexes(
    db: Db,
    safeCreateIndex: (col: Collection, spec: IndexSpecification, options?: CreateIndexesOptions) => Promise<void>
  ): Promise<void> {
    const col = db.collection('media_migration_jobs');
    await safeCreateIndex(col, { cloudinary_public_id: 1 }, { unique: true });
    await safeCreateIndex(col, { status: 1, next_attempt_at: 1 });
    await safeCreateIndex(col, { status: 1, cloudinary_delete_after: 1 });
    await safeCreateIndex(col, { created_at: -1 });
    await safeCreateIndex(col, { kind: 1, entity_id: 1 });
  }

  public static async enqueue(input: {
    kind: MediaMigrationKind;
    entityId: string;
    cloudinaryPublicId: string;
    cloudinaryUrl: string;
    sizeBytes: number;
  }): Promise<string> {
    const id = uuidv7();
    const now = new Date();
    const nextAttemptAt = new Date(now.getTime() + Environment.MEDIA_MIGRATION_MIN_AGE_MINUTES * 60_000);
    await this.getCollection().updateOne(
      { cloudinary_public_id: input.cloudinaryPublicId },
      {
        $setOnInsert: {
          _id: MongoIdHelper.toMongoId(id),
          id,
          kind: input.kind,
          entity_id: MongoIdHelper.toMongoId(input.entityId),
          status: 'pending_migration',
          cloudinary_public_id: input.cloudinaryPublicId,
          cloudinary_url: input.cloudinaryUrl,
          size_bytes: Math.max(0, Math.round(input.sizeBytes || 0)),
          imgbb_url: null,
          imgbb_delete_url: null,
          imgbb_id: null,
          attempts: 0,
          max_attempts: Environment.MEDIA_MIGRATION_MAX_ATTEMPTS,
          last_error: null,
          locked_until: null,
          next_attempt_at: nextAttemptAt,
          migrated_at: null,
          cloudinary_delete_after: null,
          completed_at: null,
          created_at: now,
          updated_at: now,
        },
      },
      { upsert: true }
    );
    return id;
  }

  public static async claimNextPending(now: Date, leaseMs: number, ignoreMinAge = false): Promise<MediaMigrationJobDoc | null> {
    const pendingMatch: Record<string, any> = {
      status: 'pending_migration',
      ...(ignoreMinAge ? {} : { next_attempt_at: { $lte: now } }),
      $or: [{ locked_until: null }, { locked_until: { $lte: now } }],
    };
    return this.getCollection().findOneAndUpdate(
      { $or: [pendingMatch, { status: 'migrating', locked_until: { $lte: now } }] },
      { $set: { status: 'migrating', locked_until: new Date(now.getTime() + leaseMs), updated_at: now } },
      { sort: { created_at: 1 }, returnDocument: 'after' }
    );
  }

  public static async markMigratedGrace(
    id: string,
    imgbb: { url: string; delete_url: string; imgbb_id: string },
    deleteAfter: Date
  ): Promise<void> {
    const now = new Date();
    await this.getCollection().updateOne(MongoIdHelper.idFilter(id), {
      $set: {
        status: 'migrated_grace',
        imgbb_url: imgbb.url,
        imgbb_delete_url: imgbb.delete_url,
        imgbb_id: imgbb.imgbb_id,
        migrated_at: now,
        cloudinary_delete_after: deleteAfter,
        locked_until: null,
        last_error: null,
        updated_at: now,
      },
    });
  }

  public static async claimNextReadyForCleanup(now: Date, leaseMs: number): Promise<MediaMigrationJobDoc | null> {
    return this.getCollection().findOneAndUpdate(
      {
        status: 'migrated_grace',
        cloudinary_delete_after: { $lte: now },
        $or: [{ locked_until: null }, { locked_until: { $lte: now } }],
      },
      { $set: { locked_until: new Date(now.getTime() + leaseMs), updated_at: now } },
      { sort: { cloudinary_delete_after: 1 }, returnDocument: 'after' }
    );
  }

  public static async markCompleted(id: string): Promise<void> {
    const now = new Date();
    await this.getCollection().updateOne(MongoIdHelper.idFilter(id), {
      $set: { status: 'completed', completed_at: now, locked_until: null, last_error: null, updated_at: now },
    });
  }

  public static async markAttemptFailed(
    id: string,
    prevAttempts: number,
    maxAttempts: number,
    errorMessage: string,
    retryDelayMs: number,
    fallbackStatus: 'pending_migration' | 'migrated_grace'
  ): Promise<void> {
    const now = new Date();
    const nextAttempts = prevAttempts + 1;
    const exhausted = nextAttempts >= maxAttempts;
    const retryAt = new Date(now.getTime() + retryDelayMs);
    await this.getCollection().updateOne(MongoIdHelper.idFilter(id), {
      $set: {
        status: exhausted ? 'failed' : fallbackStatus,
        attempts: nextAttempts,
        last_error: errorMessage.slice(0, 500),
        locked_until: null,
        updated_at: now,
        ...(fallbackStatus === 'pending_migration'
          ? { next_attempt_at: exhausted ? null : retryAt }
          : { cloudinary_delete_after: retryAt }),
      },
    });
  }

  public static async cancelByPublicId(publicId: string): Promise<void> {
    await this.getCollection().updateMany(
      { cloudinary_public_id: publicId, status: { $in: ['pending_migration', 'migrating', 'migrated_grace', 'failed'] } },
      { $set: { status: 'cancelled', locked_until: null, updated_at: new Date() } }
    );
  }
}
