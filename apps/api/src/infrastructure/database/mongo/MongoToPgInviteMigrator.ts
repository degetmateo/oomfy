import { MongoDatabase } from './MongoDatabase.js';
import { PostgresPool } from '../postgres/PostgresPool.js';

const MIGRATION_NAME = '004_mongo_invites_to_pg';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class MongoToPgInviteMigrator {
  public static async run(): Promise<number> {
    const db = MongoDatabase.getDb();
    const cols = await db.listCollections({ name: 'invite_codes' }).toArray();
    if (cols.length === 0) return 0;

    const inviteCol = db.collection<any>('invite_codes');
    const docs = await inviteCol.find({}).toArray();
    const pool = PostgresPool.getInstance();

    let migrated = 0;
    if (docs.length > 0) {
      const { rows } = await pool.query('SELECT id FROM members');
      const memberIds = new Set<string>(rows.map((r: any) => String(r.id).toLowerCase()));

      for (const doc of docs) {
        const id = (doc._id ? doc._id.toString() : String(doc.id || '')).toLowerCase();
        const code = String(doc.code || '').trim().toUpperCase();
        const createdById = doc.created_by_id ? doc.created_by_id.toString().toLowerCase() : '';
        if (!UUID_RE.test(id) || !code || !memberIds.has(createdById)) continue;

        const rawUsedBy = doc.used_by_id ? doc.used_by_id.toString().toLowerCase() : null;
        const usedById = rawUsedBy && memberIds.has(rawUsedBy) ? rawUsedBy : null;
        const usedAt = usedById && doc.used_at ? new Date(doc.used_at) : null;
        const revokedAt = doc.revoked_at ? new Date(doc.revoked_at) : null;
        const createdAt = doc.created_at ? new Date(doc.created_at) : new Date();

        await pool.query(
          `INSERT INTO invite_codes (id, code, created_by_id, created_by_role, is_admin_created, used_by_id, used_at, revoked_at, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (code) DO NOTHING`,
          [id, code, createdById, doc.created_by_role || 'member', Boolean(doc.is_admin_created), usedById, usedAt, revokedAt, createdAt]
        );
        migrated++;
      }
    }

    await inviteCol.drop().catch(() => {});
    await db.collection('mongo_migrations').updateOne(
      { name: MIGRATION_NAME },
      { $set: { applied_at: new Date(), migrated_count: migrated } },
      { upsert: true }
    );
    return migrated;
  }
}
