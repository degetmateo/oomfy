import { PostgresPool } from '../../database/postgres/PostgresPool.js';
import { TokenService } from '../../adapters/TokenService.js';

export interface SessionRecord {
  id: string;
  user_id: string;
  ip: string;
  ip_address?: string;
  platform: string;
  user_agent?: string;
  token: string;
  previous_token_hash?: string | null;
  matchedPrevious?: boolean;
  created_at: string;
  last_active_at?: string;
  auth_time?: string | null;
}

export class PostgresSessionRepository {
  public static async create(data: { id: string; user_id: string; ip: string; platform: string; token: string; authTime?: Date }): Promise<SessionRecord> {
    const tokenHash = TokenService.hashToken(data.token);
    const { rows } = await PostgresPool.getInstance().query(
      `INSERT INTO session (id, user_id, ip, platform, token, last_active_at, created_at, auth_time)
       VALUES ($1, $2, $3, $4, $5, NOW(), NOW(), COALESCE($6, NOW()))
       RETURNING id, user_id, ip, platform, token, created_at, last_active_at, auth_time;`,
      [data.id, data.user_id, data.ip, data.platform, tokenHash, data.authTime ?? null]
    );
    return rows[0];
  }

  public static async findByToken(token: string): Promise<SessionRecord | null> {
    const hash = TokenService.hashToken(token);
    const { rows } = await PostgresPool.getInstance().query(
      `SELECT id, user_id, ip, platform, token, previous_token_hash, created_at, last_active_at, auth_time
       FROM session WHERE token = $1 OR previous_token_hash = $1 LIMIT 1`,
      [hash]
    );
    if (!rows[0]) return null;
    const row = rows[0] as SessionRecord;
    return { ...row, matchedPrevious: row.previous_token_hash === hash && row.token !== hash };
  }

  public static async updateAuthTime(sessionId: string, userId: string, authTime?: Date): Promise<void> {
    await PostgresPool.getInstance().query(
      `UPDATE session SET auth_time = COALESCE($3, NOW()), last_active_at = NOW() WHERE id = $1 AND user_id = $2`,
      [sessionId, userId, authTime ?? null]
    );
  }

  public static async promoteToken(sessionId: string, rawToken: string): Promise<void> {
    const hash = TokenService.hashToken(rawToken);
    await PostgresPool.getInstance().query(
      `UPDATE session SET token = $1, previous_token_hash = NULL, last_active_at = NOW() WHERE id = $2`,
      [hash, sessionId]
    );
  }

  public static async touchActivity(sessionId: string, ip?: string, platform?: string): Promise<void> {
    await PostgresPool.getInstance().query(
      `UPDATE session
       SET last_active_at = NOW(), ip = COALESCE($2, ip), platform = COALESCE($3, platform)
       WHERE id = $1
         AND (last_active_at < NOW() - INTERVAL '1 minute'
           OR ($2::varchar IS NOT NULL AND ip IS DISTINCT FROM $2)
           OR ($3::varchar IS NOT NULL AND platform IS DISTINCT FROM $3))`,
      [sessionId, ip || null, platform || null]
    );
  }

  public static async deleteByToken(token: string): Promise<boolean> {
    const hash = TokenService.hashToken(token);
    const { rowCount } = await PostgresPool.getInstance().query(
      `DELETE FROM session WHERE token = $1 OR previous_token_hash = $1`,
      [hash]
    );
    return (rowCount ?? 0) > 0;
  }

  public static async listByUser(userId: string): Promise<SessionRecord[]> {
    const { rows } = await PostgresPool.getInstance().query(
      `SELECT id, user_id, ip, platform, created_at, last_active_at
       FROM session WHERE user_id = $1 ORDER BY last_active_at DESC, created_at DESC`,
      [userId]
    );
    return rows;
  }

  public static async deleteById(id: string, userId: string): Promise<boolean> {
    const { rowCount } = await PostgresPool.getInstance().query(`DELETE FROM session WHERE id = $1 AND user_id = $2`, [id, userId]);
    return (rowCount ?? 0) > 0;
  }

  public static async deleteAllExceptCurrent(userId: string, currentSessionId?: string, currentToken?: string): Promise<number> {
    const pool = PostgresPool.getInstance();
    if (currentSessionId) return (await pool.query(`DELETE FROM session WHERE user_id = $1 AND id <> $2`, [userId, currentSessionId])).rowCount ?? 0;
    if (currentToken) return (await pool.query(`DELETE FROM session WHERE user_id = $1 AND token <> $2`, [userId, TokenService.hashToken(currentToken)])).rowCount ?? 0;
    return (await pool.query(`DELETE FROM session WHERE user_id = $1`, [userId])).rowCount ?? 0;
  }

  public static async revokeUserSessions(userId: string): Promise<number> {
    return (await PostgresPool.getInstance().query(`DELETE FROM session WHERE user_id = $1`, [userId])).rowCount ?? 0;
  }

  public static async revokeAllSessions(preserveToken?: string, preserveSessionId?: string): Promise<number> {
    const pool = PostgresPool.getInstance();
    if (preserveSessionId) return (await pool.query(`DELETE FROM session WHERE id <> $1`, [preserveSessionId])).rowCount ?? 0;
    if (preserveToken) return (await pool.query(`DELETE FROM session WHERE token <> $1`, [TokenService.hashToken(preserveToken)])).rowCount ?? 0;
    return (await pool.query(`DELETE FROM session`)).rowCount ?? 0;
  }
}
