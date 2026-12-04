import { Collection, CreateIndexesOptions, Db, IndexSpecification } from 'mongodb';

type SafeCreateIndexFn = (
  col: Collection,
  spec: IndexSpecification,
  options?: CreateIndexesOptions
) => Promise<void>;

const BADGES_MIGRATION_NAME = '002_member_badges_default';

export class PlatformMigrationService {
  public static async ensureIndexes(_db: Db, _safeCreateIndex: SafeCreateIndexFn): Promise<void> {
    // invite_codes ahora reside en PostgreSQL con integridad referencial ACID y bloqueo transaccional.
  }

  public static async runVersionedBackfill(db: Db): Promise<void> {
    const migrations = db.collection('mongo_migrations');
    const existing = await migrations.findOne({ name: BADGES_MIGRATION_NAME });
    if (existing) return;

    await db.collection('members').updateMany(
      { badges: { $exists: false } },
      { $set: { badges: [] } }
    );
    await migrations.insertOne({ name: BADGES_MIGRATION_NAME, applied_at: new Date() });
  }
}
