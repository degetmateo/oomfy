import { Role, AdminUserSummary, GrantableBadgeId } from '@oomfy/shared';
import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../../infrastructure/repositories/mongo/MongoIdHelper.js';
import { MongoInviteCodeRepository } from '../../infrastructure/repositories/mongo/MongoInviteCodeRepository.js';
import { BadRequestError, NotFoundError } from '../../errors/AppError.js';
import { UserSyncService } from '../users/UserSyncService.js';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { AdminUserFilters, AdminUserQueryBuilder } from './AdminUserQueryBuilder.js';
import { UserStatusEnforcementHelper } from './UserStatusEnforcementHelper.js';

export class AdminUserService {
  public static async listUsers(filters: AdminUserFilters): Promise<AdminUserSummary[]> {
    const { sql, params } = AdminUserQueryBuilder.build(filters);
    const { rows } = await PostgresPool.getInstance().query(sql, params);
    const inviteCounts = await MongoInviteCodeRepository.countUsedByCreatorIds(rows.map((r: any) => String(r.id)));
    return rows.map((r: any) => ({
      ...r,
      badges: Array.isArray(r.badges) ? r.badges : [],
      invited_by_username: r.invited_by_username || null,
      invited_count: inviteCounts.get(String(r.id)) ?? 0,
    }));
  }

  public static async setUserStatus(userId: string, status: 'active' | 'suspended' | 'pending', adminId: string): Promise<{ message: string }> {
    if (userId === adminId) throw new BadRequestError('No puedes cambiar el estado de tu propia cuenta de administrador.');
    const res = await PostgresPool.getInstance().query('UPDATE members SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING id', [status, userId]);
    if (res.rowCount === 0) throw new NotFoundError('Usuario no encontrado.');
    await MongoDatabase.getDb().collection('members').updateOne(
      { $or: [{ id: userId }, ...MongoIdHelper.idFilter(userId).$or] },
      { $set: { status, updated_at: new Date() } }
    );
    await UserStatusEnforcementHelper.onStatusUpdated(userId, status);
    return { message: `Usuario actualizado a estado ${status}.` };
  }

  public static async setUserRole(userId: string, role: Role, adminId: string): Promise<{ message: string }> {
    if (userId === adminId) throw new BadRequestError('No puedes cambiar tu propio rol.');
    const res = await PostgresPool.getInstance().query('UPDATE members SET role = $1, updated_at = NOW() WHERE id = $2 RETURNING id, username', [role, userId]);
    if (res.rowCount === 0) throw new NotFoundError('Usuario no encontrado.');
    const username = res.rows[0]?.username;
    await MongoDatabase.getDb().collection('members').updateOne(
      { $or: [{ id: userId }, ...MongoIdHelper.idFilter(userId).$or] },
      { $set: { role, updated_at: new Date() } }
    );
    if (username) BackgroundTaskDispatcher.dispatch(`sync-role-${userId}`, () => UserSyncService.syncRole(userId, username, role));
    return { message: `Rol del usuario actualizado a ${role}.` };
  }

  public static async setUserBadges(userId: string, badges: GrantableBadgeId[]): Promise<{ message: string; badges: GrantableBadgeId[] }> {
    const clean = Array.from(new Set(badges));
    const res = await PostgresPool.getInstance().query(
      'UPDATE members SET badges = $1::text[], updated_at = NOW() WHERE id = $2 RETURNING id, username, badges',
      [clean, userId]
    );
    if (res.rowCount === 0) throw new NotFoundError('Usuario no encontrado.');
    const username = res.rows[0]?.username;
    await MongoDatabase.getDb().collection('members').updateOne(
      { $or: [{ id: userId }, ...MongoIdHelper.idFilter(userId).$or] },
      { $set: { badges: clean, updated_at: new Date() } }
    );
    if (username) UserSyncService.enqueueProfileSync(userId, username, { badges: clean });
    return { message: 'Badges actualizados correctamente.', badges: clean };
  }
}
