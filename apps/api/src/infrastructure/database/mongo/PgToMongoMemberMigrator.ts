import { MongoDatabase } from './MongoDatabase.js';
import { PostgresPool } from '../postgres/PostgresPool.js';
import { MongoIdHelper } from '../../repositories/mongo/MongoIdHelper.js';

const MIGRATION_NAME = '003_pg_members_to_mongo_split';

function buildMediaMeta(url?: string | null, deleteUrl?: string | null, source?: string | null, imgbbId?: string | null) {
  if (!url) return null;
  return { url, ...(deleteUrl ? { delete_url: deleteUrl } : {}), ...(source ? { source } : {}), ...(imgbbId ? { imgbb_id: imgbbId } : {}) };
}

export class PgToMongoMemberMigrator {
  public static async run(): Promise<number> {
    const pool = PostgresPool.getInstance();
    const db = MongoDatabase.getDb();
    const membersCol = db.collection<any>('members');

    const colRes = await pool.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'members'`);
    const cols = new Set<string>(colRes.rows.map((r: any) => String(r.column_name)));
    const tblRes = await pool.query(`SELECT table_name FROM information_schema.tables WHERE table_name IN ('icon', 'banner')`);
    const tables = new Set<string>(tblRes.rows.map((r: any) => String(r.table_name)));

    const hasLegacyCols = ['name', 'bio', 'pronouns', 'location', 'link', 'badges'].some((c) => cols.has(c));
    if (!hasLegacyCols && !tables.has('icon') && !tables.has('banner')) return 0;

    const selectCols = [
      'm.id', 'm.username', 'm.role', 'm.status', 'm.terms_accepted', 'm.terms_accepted_at', 'm.created_at',
      'inv.username AS invited_by_username',
      cols.has('name') ? 'm.name' : 'NULL::text AS name',
      cols.has('bio') ? 'm.bio' : 'NULL::text AS bio',
      cols.has('pronouns') ? 'm.pronouns' : 'NULL::text AS pronouns',
      cols.has('location') ? 'm.location' : 'NULL::text AS location',
      cols.has('link') ? 'm.link' : 'NULL::text AS link',
      cols.has('badges') ? 'm.badges' : 'ARRAY[]::text[] AS badges',
      tables.has('icon') ? 'i.url AS i_url, i.delete_url AS i_del, i.source AS i_src, i.imgbb_id AS i_img' : 'NULL AS i_url, NULL AS i_del, NULL AS i_src, NULL AS i_img',
      tables.has('banner') ? 'b.url AS b_url, b.delete_url AS b_del, b.source AS b_src, b.imgbb_id AS b_img' : 'NULL AS b_url, NULL AS b_del, NULL AS b_src, NULL AS b_img',
    ];
    const joins = [
      'LEFT JOIN members inv ON inv.id = m.invited_by_id',
      tables.has('icon') ? 'LEFT JOIN icon i ON i.id = m.id' : '',
      tables.has('banner') ? 'LEFT JOIN banner b ON b.id = m.id' : '',
    ].filter(Boolean).join(' ');

    const { rows } = await pool.query(`SELECT ${selectCols.join(', ')} FROM members m ${joins}`);
    let synced = 0;

    for (const r of rows) {
      const idStr = String(r.id);
      const existing = await membersCol.findOne(MongoIdHelper.idFilter(idStr));
      const setFields: Record<string, any> = {
        id: idStr,
        username: r.username,
        role: r.role || existing?.role || 'member',
        status: r.status || existing?.status || 'active',
        name: existing?.name || r.name || r.username,
        bio: existing?.bio ?? r.bio ?? null,
        pronouns: existing?.pronouns ?? r.pronouns ?? null,
        location: existing?.location ?? r.location ?? null,
        link: existing?.link ?? r.link ?? null,
        badges: Array.isArray(existing?.badges) && existing.badges.length > 0 ? existing.badges : (Array.isArray(r.badges) ? r.badges : []),
        terms_accepted: Boolean(existing?.terms_accepted || r.terms_accepted),
        terms_accepted_at: existing?.terms_accepted_at || (r.terms_accepted_at ? new Date(r.terms_accepted_at).toISOString() : null),
        invited_by_username: existing?.invited_by_username ?? r.invited_by_username ?? null,
        created_at: existing?.created_at || (r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()),
      };

      const iconUrl = existing?.icon?.url || existing?.icon_url || r.i_url || null;
      const iconMeta = buildMediaMeta(iconUrl, existing?.icon?.delete_url || r.i_del, existing?.icon?.source || r.i_src, existing?.icon?.imgbb_id || r.i_img);
      if (iconUrl || iconMeta) {
        setFields.icon_url = iconUrl;
        setFields.icon = iconMeta;
      }

      const bannerUrl = existing?.banner?.url || existing?.banner_url || r.b_url || null;
      const bannerMeta = buildMediaMeta(bannerUrl, existing?.banner?.delete_url || r.b_del, existing?.banner?.source || r.b_src, existing?.banner?.imgbb_id || r.b_img);
      if (bannerUrl || bannerMeta) {
        setFields.banner_url = bannerUrl;
        setFields.banner = bannerMeta;
      }

      await membersCol.updateOne(
        MongoIdHelper.idFilter(idStr),
        {
          $set: setFields,
          $setOnInsert: { _id: MongoIdHelper.toMongoId(idStr), follower_count: 0, followed_count: 0, publication_count: 0, show_online_status: true },
        },
        { upsert: true }
      );
      synced++;
    }

    await db.collection('mongo_migrations').updateOne({ name: MIGRATION_NAME }, { $set: { applied_at: new Date(), synced_count: synced } }, { upsert: true });
    return synced;
  }
}
