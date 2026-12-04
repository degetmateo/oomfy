import { Collection, CreateIndexesOptions, Db, IndexSpecification } from 'mongodb';

type SafeCreateIndexFn = (
  col: Collection,
  spec: IndexSpecification,
  options?: CreateIndexesOptions
) => Promise<void>;

const BADGES_MIGRATION_NAME = '002_member_badges_default';
const UNSET_ONLINE_STATUS_MIGRATION_NAME = '006_unset_member_show_online_status';

export class PlatformMigrationService {
  public static async ensureIndexes(_db: Db, _safeCreateIndex: SafeCreateIndexFn): Promise<void> {
    // invite_codes ahora reside en PostgreSQL con integridad referencial ACID y bloqueo transaccional.
  }

  public static async runVersionedBackfill(db: Db): Promise<void> {
    const migrations = db.collection('mongo_migrations');
    if (!(await migrations.findOne({ name: BADGES_MIGRATION_NAME }))) {
      await db.collection('members').updateMany(
        { badges: { $exists: false } },
        { $set: { badges: [] } }
      );
      await migrations.insertOne({ name: BADGES_MIGRATION_NAME, applied_at: new Date() });
    }

    if (!(await migrations.findOne({ name: UNSET_ONLINE_STATUS_MIGRATION_NAME }))) {
      await db.collection('members').updateMany(
        { show_online_status: { $exists: true } },
        { $unset: { show_online_status: '' } }
      );
      await migrations.insertOne({ name: UNSET_ONLINE_STATUS_MIGRATION_NAME, applied_at: new Date() });
    }
  }
}
