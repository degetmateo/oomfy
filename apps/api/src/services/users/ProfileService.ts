import { LIMITS, UpdateProfileInput, PublicUser, Role, normalizeProfileLink } from '@oomfy/shared';
import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoFollowRepository } from '../../infrastructure/repositories/mongo/MongoFollowRepository.js';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoPublicationRepository } from '../../infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { NotFoundError, BadRequestError, ForbiddenError } from '../../errors/AppError.js';
import { SystemSettingsService } from '../admin/SystemSettingsService.js';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { UserSyncService } from './UserSyncService.js';
import { ProfileMediaService } from './ProfileMediaService.js';
import { ChatPrivacyService } from '../chat/ChatPrivacyService.js';

export class ProfileService {
  public static async getProfile(username: string, viewerId?: string): Promise<PublicUser> {
    const profile = await MongoMemberRepository.findByUsername(username);
    if (!profile) throw new NotFoundError(`Usuario @${username} no encontrado.`);

    if (viewerId && viewerId !== profile.id) {
      const [isFollowing, followsYou, blockStatus] = await Promise.all([
        MongoFollowRepository.isFollowing(viewerId, profile.id),
        MongoFollowRepository.isFollowing(profile.id, viewerId),
        MongoBlockRepository.getBlockStatus(viewerId, profile.id),
      ]);
      profile.is_following = isFollowing;
      profile.follows_you = followsYou;
      profile.is_blocked = blockStatus.isBlocked;
      profile.has_blocked_viewer = blockStatus.hasBlockedViewer;
      const msgPerm = await ChatPrivacyService.evaluateForMember(viewerId, profile, {
        isBlocked: blockStatus.isBlocked || blockStatus.hasBlockedViewer,
        recipientFollowsSender: followsYou,
      });
      profile.can_message = msgPerm.allowed;
      profile.chat_privacy_reason = msgPerm.allowed ? null : (msgPerm.reason ?? null);
    }

    if (viewerId && profile.pinned_publication_id) {
      profile.pinned_publication = await MongoPublicationRepository.findById(profile.pinned_publication_id, viewerId);
      if (!profile.pinned_publication) profile.pinned_publication_id = null;
    } else if (!viewerId) {
      profile.pinned_publication = null;
      profile.pinned_publication_id = null;
    }

    return profile;
  }

  public static async updateProfile(
    userId: string,
    input: UpdateProfileInput,
    files: { icon?: Express.Multer.File; banner?: Express.Multer.File } = {},
    actorRole?: Role
  ): Promise<PublicUser> {
    const existingMember = await MongoMemberRepository.findById(userId);
    if (!existingMember) throw new NotFoundError('Usuario no encontrado.');

    const settings = await SystemSettingsService.getSettings();
    const effectiveRole = actorRole || existingMember.role;
    if (settings.disable_profile_editing && effectiveRole !== 'admin') {
      throw new ForbiddenError('La edición de perfiles está desactivada temporalmente por mantenimiento.');
    }

    let normalizedLink: string | null | undefined = input.link;
    if (typeof input.link === 'string') {
      const trimmedLink = input.link.trim();
      if (!trimmedLink) {
        normalizedLink = null;
      } else {
        const parsedLink = normalizeProfileLink(trimmedLink);
        if (!parsedLink) throw new BadRequestError('Ingresa un enlace válido (ej. ejemplo.com o https://ejemplo.com).');
        if (parsedLink.length > LIMITS.LINK_MAX) throw new BadRequestError(`Máximo ${LIMITS.LINK_MAX} caracteres.`);
        normalizedLink = parsedLink;
      }
    }

    const [iconUrl, bannerUrl] = await Promise.all([
      ProfileMediaService.applyMediaUpdate('icon', userId, input.icon_action, files.icon),
      ProfileMediaService.applyMediaUpdate('banner', userId, input.banner_action, files.banner),
    ]);

    const normalizedPronouns = input.pronouns !== undefined
      ? (typeof input.pronouns === 'string' ? (input.pronouns.trim() || null) : null)
      : undefined;

    const mongoUpdates: Partial<PublicUser> & { id: string; username: string } = { id: userId, username: existingMember.username };
    if (input.name !== undefined) mongoUpdates.name = input.name;
    if (input.bio !== undefined) mongoUpdates.bio = input.bio;
    if (normalizedPronouns !== undefined) mongoUpdates.pronouns = normalizedPronouns;
    if (input.location !== undefined) mongoUpdates.location = input.location;
    if (normalizedLink !== undefined) mongoUpdates.link = normalizedLink;
    if (iconUrl !== undefined) mongoUpdates.icon_url = iconUrl;
    if (bannerUrl !== undefined) mongoUpdates.banner_url = bannerUrl;

    await MongoMemberRepository.createOrUpdate(mongoUpdates);
    if (iconUrl !== undefined || bannerUrl !== undefined) ProfileMediaService.invalidateCache(existingMember.username);
    UserSyncService.enqueueProfileSync(userId, existingMember.username, { name: input.name, icon_url: iconUrl, banner_url: bannerUrl });
    await BackgroundTaskDispatcher.waitForIdle();

    const updated = (await MongoMemberRepository.findById(userId))!;
    if (updated.pinned_publication_id) {
      updated.pinned_publication = await MongoPublicationRepository.findById(updated.pinned_publication_id, userId);
      if (!updated.pinned_publication) updated.pinned_publication_id = null;
    }
    return updated;
  }

  public static async acceptTerms(userId: string): Promise<PublicUser> {
    await PostgresPool.getInstance().query(`UPDATE members SET terms_accepted = TRUE, terms_accepted_at = COALESCE(terms_accepted_at, NOW()) WHERE id = $1`, [userId]);
    const updated = await MongoMemberRepository.acceptTerms(userId);
    if (!updated) throw new NotFoundError('Usuario no encontrado.');
    return updated;
  }

  public static getUserIcon = (username: string) => ProfileMediaService.getUserIcon(username);
  public static getUserBanner = (username: string) => ProfileMediaService.getUserBanner(username);
}
