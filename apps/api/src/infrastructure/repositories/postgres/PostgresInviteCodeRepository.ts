import { InviteCodeRecord, InviteCodeStatus, Role } from '@oomfy/shared';
import { PgExecutor, PostgresPool } from '../../database/postgres/PostgresPool.js';

export interface NewInviteDoc {
  id: string;
  code: string;
  created_by_id: string;
  created_by_username: string;
  created_by_role: Role;
  is_admin_created: boolean;
  created_at: Date;
}

const SELECT_WITH_MEMBERS = `
  SELECT ic.id, ic.code, ic.created_by_id, COALESCE(c.username, '') AS created_by_username,
         ic.created_by_role, ic.is_admin_created, ic.used_by_id, u.username AS used_by_username,
         ic.used_at, ic.revoked_at, ic.created_at
  FROM invite_codes ic
  LEFT JOIN members c ON c.id = ic.created_by_id
  LEFT JOIN members u ON u.id = ic.used_by_id
`;

export class PostgresInviteCodeRepository {
  public static toDomain(row: any): InviteCodeRecord {
    const status: InviteCodeStatus = row.used_by_id ? 'used' : row.revoked_at ? 'revoked' : 'available';
    return {
      id: String(row.id),
      code: String(row.code),
      status,
      created_by_id: String(row.created_by_id || ''),
      created_by_username: String(row.created_by_username || ''),
      created_by_role: (row.created_by_role || 'member') as Role,
      is_admin_created: Boolean(row.is_admin_created),
      used_by_id: row.used_by_id ? String(row.used_by_id) : null,
      used_by_username: row.used_by_username || null,
      used_at: row.used_at ? new Date(row.used_at).toISOString() : null,
      revoked_at: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
      created_at: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    };
  }

  public static async createMany(docs: NewInviteDoc[]): Promise<InviteCodeRecord[]> {
    if (docs.length === 0) return [];
    const pool = PostgresPool.getInstance();
    const out: InviteCodeRecord[] = [];
    for (const d of docs) {
      const cleanCode = d.code.trim().toUpperCase();
      const { rows } = await pool.query(
        `INSERT INTO invite_codes (id, code, created_by_id, created_by_role, is_admin_created, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, code, created_by_id, created_by_role, is_admin_created, used_by_id, used_at, revoked_at, created_at`,
        [d.id, cleanCode, d.created_by_id, d.created_by_role, d.is_admin_created, d.created_at]
      );
      out.push(this.toDomain({ ...rows[0], created_by_username: d.created_by_username, used_by_username: null }));
    }
    return out;
  }

  public static async findById(id: string): Promise<InviteCodeRecord | null> {
    const { rows } = await PostgresPool.getInstance().query(`${SELECT_WITH_MEMBERS} WHERE ic.id = $1 LIMIT 1`, [id]);
    return rows[0] ? this.toDomain(rows[0]) : null;
  }

  public static async lockAvailableForClaim(code: string, client: PgExecutor): Promise<{ id: string; code: string; created_by_id: string } | null> {
    const { rows } = await client.query(
      `SELECT id, code, created_by_id FROM invite_codes WHERE code = $1 AND used_by_id IS NULL AND revoked_at IS NULL FOR UPDATE`,
      [code.trim().toUpperCase()]
    );
    return rows[0] || null;
  }

  public static async markUsed(inviteId: string, userId: string, client: PgExecutor): Promise<void> {
    await client.query(`UPDATE invite_codes SET used_by_id = $1, used_at = NOW() WHERE id = $2`, [userId, inviteId]);
  }

  public static async findLatestMemberInviteSince(userId: string, sinceDate: Date | null): Promise<InviteCodeRecord | null> {
    const params: any[] = [userId];
    const dateCond = sinceDate ? `AND ic.created_at > $2` : '';
    if (sinceDate) params.push(sinceDate);
    const { rows } = await PostgresPool.getInstance().query(
      `${SELECT_WITH_MEMBERS} WHERE ic.created_by_id = $1 AND ic.is_admin_created = FALSE ${dateCond} ORDER BY ic.created_at DESC LIMIT 1`,
      params
    );
    return rows[0] ? this.toDomain(rows[0]) : null;
  }

  public static async listByCreator(userId: string, limit = 50): Promise<InviteCodeRecord[]> {
    const { rows } = await PostgresPool.getInstance().query(
      `${SELECT_WITH_MEMBERS} WHERE ic.created_by_id = $1 ORDER BY ic.created_at DESC LIMIT $2`,
      [userId, limit]
    );
    return rows.map(this.toDomain);
  }

  public static async listAdmin(filters: { status?: string; creator_username?: string | null; limit?: number }): Promise<InviteCodeRecord[]> {
    const conds: string[] = [];
    const params: any[] = [];
    if (filters.status === 'available') conds.push('ic.used_by_id IS NULL AND ic.revoked_at IS NULL');
    else if (filters.status === 'used') conds.push('ic.used_by_id IS NOT NULL');
    else if (filters.status === 'revoked') conds.push('ic.revoked_at IS NOT NULL AND ic.used_by_id IS NULL');
    if (filters.creator_username?.trim()) {
      params.push(filters.creator_username.trim());
      conds.push(`LOWER(c.username) = LOWER($${params.length})`);
    }
    params.push(filters.limit || 50);
    const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
    const { rows } = await PostgresPool.getInstance().query(
      `${SELECT_WITH_MEMBERS} ${where} ORDER BY ic.created_at DESC LIMIT $${params.length}`,
      params
    );
    return rows.map(this.toDomain);
  }

  public static async revokeById(id: string): Promise<boolean> {
    const { rowCount } = await PostgresPool.getInstance().query(
      `UPDATE invite_codes SET revoked_at = NOW() WHERE id = $1 AND used_by_id IS NULL AND revoked_at IS NULL`,
      [id]
    );
    return (rowCount ?? 0) > 0;
  }

  public static async countUsedByCreatorIds(userIds: string[]): Promise<Map<string, number>> {
    if (userIds.length === 0) return new Map();
    const { rows } = await PostgresPool.getInstance().query(
      `SELECT created_by_id, COUNT(*)::int AS count FROM invite_codes WHERE created_by_id = ANY($1::uuid[]) AND used_by_id IS NOT NULL GROUP BY created_by_id`,
      [userIds]
    );
    const map = new Map<string, number>();
    for (const r of rows) if (r.created_by_id) map.set(String(r.created_by_id), Number(r.count || 0));
    return map;
  }
}
