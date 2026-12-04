import { Role, UserStatus } from '@oomfy/shared';
import { PgExecutor, PostgresPool } from '../../database/postgres/PostgresPool.js';

export interface CoreUserIdentity {
  id: string;
  username: string;
  email: string;
  role: Role;
  status: UserStatus;
  terms_accepted?: boolean;
  terms_accepted_at?: string | null;
  invited_by_id?: string | null;
  invited_by_username?: string | null;
  invite_code_used?: string | null;
  created_at: string;
}

export interface CreateUserData {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  role?: Role;
  status?: UserStatus;
  acceptedTerms?: boolean;
  invitedById?: string | null;
  inviteCodeUsed?: string | null;
}

export class PostgresUserRepository {
  public static async create(data: CreateUserData, client?: PgExecutor): Promise<CoreUserIdentity> {
    const q = `
      INSERT INTO members (id, username, email, password, role, status, terms_accepted, terms_accepted_at, invited_by_id, invite_code_used, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 THEN NOW() ELSE NULL END, $8, $9, NOW(), NOW())
      RETURNING id, username, email, role, status, terms_accepted, terms_accepted_at, invited_by_id, invite_code_used, created_at;
    `;
    const executor = client || PostgresPool.getInstance();
    const { rows } = await executor.query(q, [
      data.id, data.username.toLowerCase(), data.email.toLowerCase(),
      data.passwordHash, data.role || 'member', data.status || 'pending', Boolean(data.acceptedTerms),
      data.invitedById || null, data.inviteCodeUsed || null,
    ]);
    return rows[0];
  }

  public static async findByUsernameOrEmail(identifier: string): Promise<(CoreUserIdentity & { password: string }) | null> {
    const { rows } = await PostgresPool.getInstance().query(
      `SELECT u.id, u.username, u.email, u.password, u.role, u.status,
              u.terms_accepted, u.terms_accepted_at, u.invited_by_id, inv.username AS invited_by_username,
              u.invite_code_used, u.created_at
       FROM members u
       LEFT JOIN members inv ON inv.id = u.invited_by_id
       WHERE LOWER(u.username) = LOWER($1) OR LOWER(u.email) = LOWER($1);`,
      [identifier.toLowerCase()]
    );
    return rows[0] || null;
  }

  public static async findByUsername(username: string): Promise<Pick<CoreUserIdentity, 'id' | 'username' | 'role' | 'status'> | null> {
    const { rows } = await PostgresPool.getInstance().query(
      `SELECT id, username, role, status FROM members WHERE LOWER(username) = LOWER($1) LIMIT 1`,
      [username.trim()]
    );
    return rows[0] || null;
  }

  public static async findById(id: string): Promise<CoreUserIdentity | null> {
    const { rows } = await PostgresPool.getInstance().query(
      `SELECT u.id, u.username, u.email, u.role, u.status,
              u.terms_accepted, u.terms_accepted_at, u.invited_by_id, inv.username AS invited_by_username,
              u.invite_code_used, u.created_at
       FROM members u
       LEFT JOIN members inv ON inv.id = u.invited_by_id
       WHERE u.id = $1;`,
      [id]
    );
    return rows[0] || null;
  }

  public static async activateUser(id: string): Promise<boolean> {
    const { rowCount } = await PostgresPool.getInstance().query(
      `UPDATE members SET status = 'active', updated_at = NOW() WHERE id = $1 AND status = 'pending'`,
      [id]
    );
    return (rowCount ?? 0) > 0;
  }

  public static async updatePassword(id: string, passwordHash: string): Promise<void> {
    await PostgresPool.getInstance().query(`UPDATE members SET password = $1, updated_at = NOW() WHERE id = $2`, [passwordHash, id]);
  }

  public static async deleteById(id: string): Promise<boolean> {
    const { rowCount } = await PostgresPool.getInstance().query(`DELETE FROM members WHERE id = $1`, [id]);
    return (rowCount ?? 0) > 0;
  }
}
