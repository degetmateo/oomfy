import { GrantableBadgeId, LIMITS, Role } from '@oomfy/shared';
import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../../infrastructure/repositories/mongo/MongoIdHelper.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { PasswordHasher } from '../../infrastructure/adapters/PasswordHasher.js';
import { BadRequestError, NotFoundError } from '../../errors/AppError.js';
import { UserSyncService } from '../users/UserSyncService.js';
import { UserStatusEnforcementHelper } from './UserStatusEnforcementHelper.js';

export interface AdminUserUpdateInput {
  name?: string;
  username?: string;
  email?: string;
  password?: string;
  status?: 'active' | 'pending' | 'suspended';
  role?: Role;
  badges?: GrantableBadgeId[];
}

const USERNAME_RE = new RegExp(`^[a-zA-Z0-9_]{${LIMITS.USERNAME_MIN},${LIMITS.USERNAME_MAX}}$`);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export class AdminUserUpdateService {
  public static async updateUser(userId: string, adminId: string, input: AdminUserUpdateInput) {
    const pool = PostgresPool.getInstance();
    const currentRes = await pool.query('SELECT id, username, role, status FROM members WHERE id = $1', [userId]);
    if (currentRes.rowCount === 0) throw new NotFoundError('Usuario no encontrado.');
    const current = currentRes.rows[0];
    const mongoCurrent = await MongoMemberRepository.findRawById(userId).catch(() => null);
    const currentName = mongoCurrent?.name || current.username;

    const pgUpdates: Record<string, any> = {};
    const mongoUpdates: Record<string, any> = {};

    if (input.name?.trim()) mongoUpdates.name = input.name.trim().slice(0, LIMITS.NAME_MAX);

    if (input.username?.trim()) {
      const cleanUser = input.username.trim().toLowerCase();
      if (!USERNAME_RE.test(cleanUser)) {
        throw new BadRequestError(`El username debe tener ${LIMITS.USERNAME_MIN}-${LIMITS.USERNAME_MAX} caracteres (solo letras del alfabeto inglés, números y guiones bajos).`);
      }
      pgUpdates.username = cleanUser;
      mongoUpdates.username = cleanUser;
    }

    if (input.email?.trim()) {
      const cleanEmail = input.email.trim().toLowerCase();
      if (!EMAIL_RE.test(cleanEmail)) throw new BadRequestError('El formato del correo electrónico no es válido.');
      pgUpdates.email = cleanEmail;
    }

    if (input.password && input.password.trim().length > 0) {
      if (input.password.length < LIMITS.PASSWORD_MIN || input.password.length > LIMITS.PASSWORD_MAX) {
        throw new BadRequestError(`La contraseña debe tener entre ${LIMITS.PASSWORD_MIN} y ${LIMITS.PASSWORD_MAX} caracteres.`);
      }
      pgUpdates.password = await PasswordHasher.hash(input.password);
    }

    if (input.status) {
      if (!['active', 'pending', 'suspended'].includes(input.status)) throw new BadRequestError('Estado inválido.');
      if (userId === adminId && input.status === 'suspended') throw new BadRequestError('No puedes suspender tu propia cuenta.');
      pgUpdates.status = input.status;
      mongoUpdates.status = input.status;
    }

    if (input.role) {
      if (!['member', 'tester', 'mod', 'admin'].includes(input.role)) throw new BadRequestError('Rol inválido.');
      if (userId === adminId && input.role !== 'admin') throw new BadRequestError('No puedes remover tu propio rol de administrador.');
      pgUpdates.role = input.role;
      mongoUpdates.role = input.role;
    }

    if (input.badges !== undefined) {
      mongoUpdates.badges = Array.from(new Set(input.badges));
    }

    if (Object.keys(pgUpdates).length === 0 && Object.keys(mongoUpdates).length === 0) {
      return { message: 'Sin cambios.', user: { ...current, name: currentName, badges: mongoCurrent?.badges || [] } };
    }

    let pgRow = current;
    if (Object.keys(pgUpdates).length > 0) {
      const isolation = pgUpdates.username || pgUpdates.email ? 'SERIALIZABLE' : 'READ COMMITTED';
      try {
        pgRow = await PostgresPool.withTransaction(async (client) => {
          if (pgUpdates.username) {
            const dup = await client.query('SELECT 1 FROM members WHERE LOWER(username) = $1 AND id <> $2', [pgUpdates.username, userId]);
            if (dup.rowCount && dup.rowCount > 0) throw new BadRequestError('El nombre de usuario ya está en uso.');
          }
          if (pgUpdates.email) {
            const dupEmail = await client.query('SELECT 1 FROM members WHERE LOWER(email) = $1 AND id <> $2', [pgUpdates.email, userId]);
            if (dupEmail.rowCount && dupEmail.rowCount > 0) throw new BadRequestError('El correo electrónico ya está en uso.');
          }
          const keys = Object.keys(pgUpdates);
          const setSql = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
          const { rows } = await client.query(
            `UPDATE members SET ${setSql}, updated_at = NOW() WHERE id = $1 RETURNING id, username, role, status`,
            [userId, ...keys.map((k) => pgUpdates[k])]
          );
          return rows[0] || current;
        }, isolation);
      } catch (err: any) {
        if (err?.code === '23505' || err?.code === '40001') {
          throw new BadRequestError('El nombre de usuario o correo electrónico ya está en uso.');
        }
        throw err;
      }
    }

    if (Object.keys(mongoUpdates).length > 0) {
      await MongoDatabase.getDb().collection('members').updateOne(
        { $or: [{ id: userId }, ...MongoIdHelper.idFilter(userId).$or] },
        { $set: { ...mongoUpdates, updated_at: new Date() } }
      );
    }

    const updatedUser = {
      ...pgRow,
      name: mongoUpdates.name ?? currentName,
      badges: mongoUpdates.badges ?? mongoCurrent?.badges ?? [],
    };
    await UserStatusEnforcementHelper.onStatusUpdated(userId, pgUpdates.status);
    if (pgUpdates.password || pgUpdates.email || pgUpdates.username || (pgUpdates.role && pgUpdates.role !== current.role)) {
      await UserStatusEnforcementHelper.revokeForSecurityChange(userId);
    }
    if (pgUpdates.username && pgUpdates.username !== current.username) UserSyncService.enqueueUsernameSync(userId, current.username, pgUpdates.username);
    if ((mongoUpdates.name && mongoUpdates.name !== currentName) || (pgUpdates.role && pgUpdates.role !== current.role) || mongoUpdates.badges !== undefined) {
      UserSyncService.enqueueProfileSync(userId, updatedUser.username, { name: mongoUpdates.name, role: pgUpdates.role, badges: mongoUpdates.badges });
    }
    return { message: 'Usuario actualizado correctamente.', user: updatedUser };
  }
}
