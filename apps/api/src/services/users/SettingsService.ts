import { ChatPrivacy } from '@oomfy/shared';
import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';
import { PostgresUserRepository } from '../../infrastructure/repositories/postgres/PostgresUserRepository.js';
import { PostgresSessionRepository } from '../../infrastructure/repositories/postgres/PostgresSessionRepository.js';
import { AuthSessionValidator } from '../auth/AuthSessionValidator.js';
import { SocketGateway } from '../../socket/SocketGateway.js';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { PresenceService } from '../presence/PresenceService.js';
import { PasswordHasher } from '../../infrastructure/adapters/PasswordHasher.js';
import { BadRequestError, NotFoundError, UnauthorizedError, ForbiddenError } from '../../errors/AppError.js';
import { MongoIdHelper } from '../../infrastructure/repositories/mongo/MongoIdHelper.js';
import { SystemSettingsService } from '../admin/SystemSettingsService.js';
import { UserSyncService } from './UserSyncService.js';
import { ProfileMediaService } from './ProfileMediaService.js';

export class SettingsService {
  public static async updateUsername(userId: string, newUsername: string): Promise<{ username: string }> {
    const user = await PostgresUserRepository.findById(userId);
    if (!user) throw new NotFoundError('Usuario no encontrado.');

    const settings = await SystemSettingsService.getSettings();
    if (settings.disable_profile_editing && user.role !== 'admin') {
      throw new ForbiddenError('La edición de perfiles está desactivada temporalmente por mantenimiento.');
    }

    const cleanUsername = newUsername.trim().toLowerCase();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanUsername)) {
      throw new BadRequestError('El nombre de usuario debe tener entre 3 y 20 caracteres (solo letras del alfabeto inglés, números y guiones bajos).');
    }

    try {
      await PostgresPool.withTransaction(async (client) => {
        const existing = await client.query(
          'SELECT id FROM members WHERE LOWER(username) = LOWER($1) AND id <> $2',
          [cleanUsername, userId]
        );
        if (existing.rows.length > 0) {
          throw new BadRequestError('Ese nombre de usuario ya está en uso por otra cuenta.');
        }
        await client.query('UPDATE members SET username = $1, updated_at = NOW() WHERE id = $2', [cleanUsername, userId]);
      }, 'SERIALIZABLE');
    } catch (err: any) {
      if (err?.code === '23505' || err?.code === '40001') {
        throw new BadRequestError('Ese nombre de usuario ya está en uso por otra cuenta.');
      }
      throw err;
    }

    const db = MongoDatabase.getDb();
    await db.collection('members').updateOne(
      MongoIdHelper.idFilter(userId),
      { $set: { username: cleanUsername } }
    );

    ProfileMediaService.invalidateCache(user.username);
    UserSyncService.enqueueUsernameSync(userId, user.username, cleanUsername);
    return { username: cleanUsername };
  }

  public static async updatePassword(userId: string, currentPass: string, newPass: string, currentSessionId?: string): Promise<void> {
    if (!newPass || newPass.length < 8) {
      throw new BadRequestError('La nueva contraseña debe tener al menos 8 caracteres.');
    }

    const user = await PostgresUserRepository.findById(userId);
    if (!user) throw new NotFoundError('Usuario no encontrado.');

    const pool = PostgresPool.getInstance();
    const { rows } = await pool.query('SELECT password FROM members WHERE id = $1', [userId]);
    if (!rows[0]) throw new NotFoundError('Usuario no encontrado.');

    const isValid = await PasswordHasher.compare(currentPass, rows[0].password);
    if (!isValid) {
      throw new UnauthorizedError('La contraseña actual es incorrecta.');
    }

    const hashed = await PasswordHasher.hash(newPass);
    await PostgresUserRepository.updatePassword(userId, hashed);
    if (currentSessionId) {
      await PostgresSessionRepository.deleteAllExceptCurrent(userId, currentSessionId);
      AuthSessionValidator.revokeUserBefore(userId, currentSessionId);
    } else {
      await PostgresSessionRepository.revokeUserSessions(userId);
      AuthSessionValidator.revokeUserBefore(userId);
      SocketGateway.disconnectUser(userId);
    }
  }

  public static async updateChatPrivacy(userId: string, chatPrivacy: ChatPrivacy): Promise<{ chat_privacy: ChatPrivacy }> {
    const member = await MongoMemberRepository.findById(userId);
    if (!member) throw new NotFoundError('Usuario no encontrado.');
    await MongoMemberRepository.setChatPrivacy(userId, chatPrivacy);
    return { chat_privacy: chatPrivacy };
  }

  public static async updatePresenceSettings(
    userId: string,
    notifyFollowersOnConnect: boolean
  ): Promise<{ notify_followers_on_connect: boolean }> {
    const member = await MongoMemberRepository.findById(userId);
    if (!member) throw new NotFoundError('Usuario no encontrado.');
    await MongoMemberRepository.setNotifyFollowersOnConnect(userId, notifyFollowersOnConnect);
    await PresenceService.updateVisibilityPreference(
      { id: userId, username: member.username, name: member.name },
      notifyFollowersOnConnect
    );
    return { notify_followers_on_connect: notifyFollowersOnConnect };
  }
}
