import { Collection, CreateIndexesOptions, Db, IndexSpecification } from 'mongodb';

type SafeCreateIndexFn = (
  col: Collection,
  spec: IndexSpecification,
  options?: CreateIndexesOptions
) => Promise<void>;

const BADGES_MIGRATION_NAME = '002_member_badges_default';

export class PlatformMigrationService {
  public static async ensureIndexes(db: Db, safeCreateIndex: SafeCreateIndexFn): Promise<void> {
    const inviteCodes = db.collection('invite_codes');
    await safeCreateIndex(inviteCodes, { code: 1 }, { unique: true });
    await safeCreateIndex(inviteCodes, { created_by_id: 1, created_at: -1 });
    await safeCreateIndex(inviteCodes, { used_by_id: 1 }, { sparse: true });
    await safeCreateIndex(inviteCodes, { created_at: -1 });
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
