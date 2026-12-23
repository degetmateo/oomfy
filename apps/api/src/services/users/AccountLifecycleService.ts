import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../../infrastructure/repositories/mongo/MongoIdHelper.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoMemberMediaRepository } from '../../infrastructure/repositories/mongo/MongoMemberMediaRepository.js';
import { CassandraChatRepository } from '../../infrastructure/repositories/cassandra/CassandraChatRepository.js';
import { CassandraChatMaintenanceRepository } from '../../infrastructure/repositories/cassandra/CassandraChatMaintenanceRepository.js';
import { CassandraMessageMaintenanceRepository } from '../../infrastructure/repositories/cassandra/CassandraMessageMaintenanceRepository.js';
import { MongoBookmarkRepository } from '../../infrastructure/repositories/mongo/MongoBookmarkRepository.js';
import { MongoAffinityRepository } from '../../infrastructure/repositories/mongo/MongoAffinityRepository.js';
import { MongoThreadUnmentionRepository } from '../../infrastructure/repositories/mongo/MongoThreadUnmentionRepository.js';
import { ForYouCacheRegistry } from '../../infrastructure/cache/ForYouCacheRegistry.js';
import { PushSubscriptionRepository } from '../../infrastructure/repositories/mongo/PushSubscriptionRepository.js';
import { PostgresSessionRepository } from '../../infrastructure/repositories/postgres/PostgresSessionRepository.js';
import { PostgresPasskeyRepository } from '../../infrastructure/repositories/postgres/PostgresPasskeyRepository.js';
import { PasswordHasher } from '../../infrastructure/adapters/PasswordHasher.js';
import { MediaAssetReference, MediaStorageService } from '../media/MediaStorageService.js';
import { AuthSessionValidator } from '../auth/AuthSessionValidator.js';
import { SocketGateway } from '../../socket/SocketGateway.js';
import { ProfileMediaService } from './ProfileMediaService.js';
import { NotFoundError, UnauthorizedError } from '../../errors/AppError.js';

export class AccountLifecycleService {
  public static async exportMyData(userId: string) {
    const pool = PostgresPool.getInstance();
    const { rows } = await pool.query(
      `SELECT id, username, email, role, status, terms_accepted, terms_accepted_at, invited_by_id, invite_code_used, created_at, updated_at
       FROM members WHERE id = $1`,
      [userId]
    );
    if (!rows[0]) throw new NotFoundError('Usuario no encontrado.');

    const db = MongoDatabase.getDb();
    const variants = MongoIdHelper.idVariants(userId);
    const [mongoProfile, sessions, passkeys, publications, follows, notifications, chats, messages, pushPrefs, topicAffinities, threadUnmentions] = await Promise.all([
      MongoMemberRepository.findRawById(userId).catch(() => null),
      PostgresSessionRepository.listByUser(userId),
      PostgresPasskeyRepository.findByUserId(userId),
      db.collection('publications').find({ $or: [{ 'author.id': { $in: variants } }, { 'author._id': { $in: variants } }] }).toArray(),
      db.collection('follows').find({ $or: [{ follower_id: { $in: variants } }, { followed_id: { $in: variants } }] }).toArray(),
      db.collection('notifications').find({ recipient_id: { $in: variants } }).toArray(),
      CassandraChatRepository.listUserChats(userId),
      CassandraMessageMaintenanceRepository.listBySender(userId),
      PushSubscriptionRepository.getPreferences(userId),
      MongoAffinityRepository.getAllTopics(userId),
      MongoThreadUnmentionRepository.findByUserId(userId),
    ]);

    return {
      exported_at: new Date().toISOString(),
      account: {
        ...rows[0],
        name: mongoProfile?.name || rows[0].username,
        bio: mongoProfile?.bio ?? null,
        pronouns: mongoProfile?.pronouns ?? null,
        location: mongoProfile?.location ?? null,
        link: mongoProfile?.link ?? null,
        icon_url: mongoProfile?.icon_url ?? null,
        banner_url: mongoProfile?.banner_url ?? null,
        badges: mongoProfile?.badges ?? [],
        pinned_publication_id: mongoProfile?.pinned_publication_id ?? null,
      },
      sessions,
      passkeys: passkeys.map(PostgresPasskeyRepository.toSummary),
      publications: publications.map(({ images, ...rest }) => ({
        ...rest,
        images: (images || []).map((img: any) => ({ url: img.url, source: img.source, index: img.index })),
      })),
      follows,
      notifications,
      chats,
      messages,
      push_preferences: pushPrefs.preferences,
      topic_affinities: topicAffinities,
      thread_unmentions: threadUnmentions,
    };
  }

  public static async deleteMyAccount(userId: string, password: string): Promise<{ message: string }> {
    const pool = PostgresPool.getInstance();
    const { rows } = await pool.query('SELECT id, username, password FROM members WHERE id = $1', [userId]);
    if (!rows[0]) throw new NotFoundError('Usuario no encontrado.');

    const valid = await PasswordHasher.compare(password, rows[0].password);
    if (!valid) throw new UnauthorizedError('Contraseña incorrecta.');

    const mediaMeta = await MongoMemberMediaRepository.getMediaMetadata(userId).catch(() => ({ icon: null, banner: null }));
    const mediaRefs: MediaAssetReference[] = [];
    if (mediaMeta.icon?.delete_url || mediaMeta.icon?.cloudinary_public_id) mediaRefs.push(mediaMeta.icon);
    if (mediaMeta.banner?.delete_url || mediaMeta.banner?.cloudinary_public_id) mediaRefs.push(mediaMeta.banner);

    const db = MongoDatabase.getDb();
    const variants = MongoIdHelper.idVariants(userId);
    const [userPubs, userMessagesMeta] = await Promise.all([
      db.collection('publications')
        .find({ $or: [{ 'author.id': { $in: variants } }, { 'author._id': { $in: variants } }] }, { projection: { images: 1 } })
        .toArray(),
      CassandraMessageMaintenanceRepository.listMediaMetaBySender(userId),
    ]);
    for (const pub of userPubs) {
      for (const img of pub.images || []) {
        if (img?.delete_url || img?.cloudinary_public_id) mediaRefs.push(img);
      }
    }
    for (const meta of userMessagesMeta) {
      if (meta?.delete_url || meta?.cloudinary_public_id) mediaRefs.push(meta);
    }

    await PostgresSessionRepository.revokeUserSessions(userId);
    AuthSessionValidator.suspendUser(userId);
    SocketGateway.disconnectUser(userId);

    await Promise.all([
      db.collection('publications').deleteMany({ $or: [{ 'author.id': { $in: variants } }, { 'author._id': { $in: variants } }] }),
      db.collection('upvotes').deleteMany({ user_id: { $in: variants } }),
      db.collection('follows').deleteMany({ $or: [{ follower_id: { $in: variants } }, { followed_id: { $in: variants } }] }),
      db.collection('notifications').deleteMany({ $or: [{ recipient_id: { $in: variants } }, { 'sender.id': { $in: variants } }] }),
      CassandraMessageMaintenanceRepository.deleteAllBySender(userId),
      PushSubscriptionRepository.deleteByUserId(userId),
      MongoBookmarkRepository.deleteByUserId(userId),
      MongoAffinityRepository.deleteByUserId(userId),
      MongoThreadUnmentionRepository.deleteByUserId(userId),
      db.collection('publications').updateMany(
        { $or: [{ 'reply_mentions.user_id': { $in: variants } }, { 'reply_mentions.id': { $in: variants } }] },
        { $pull: { reply_mentions: { $or: [{ id: { $in: variants } }, { user_id: { $in: variants } }] } } as any }
      ),
      ForYouCacheRegistry.get().purgeUser(userId),
      MongoMemberRepository.deleteById(userId),
    ]);
    await CassandraChatMaintenanceRepository.removeUserFromAllChats(userId);

    await pool.query('DELETE FROM members WHERE id = $1', [userId]);
    ProfileMediaService.invalidateCache(rows[0].username);
    for (const ref of mediaRefs) MediaStorageService.delete(ref).catch(() => {});

    return { message: 'Tu cuenta y datos asociados han sido eliminados permanentemente.' };
  }
}
