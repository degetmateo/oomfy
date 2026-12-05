import { MediaStorageService } from '../media/MediaStorageService.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoMemberMediaRepository } from '../../infrastructure/repositories/mongo/MongoMemberMediaRepository.js';
import { MongoMediaMigrationRepository } from '../../infrastructure/repositories/mongo/MongoMediaMigrationRepository.js';

export class ProfileMediaService {
  private static mediaCache = new Map<string, { icon_url: string | null; banner_url: string | null; cachedAt: number }>();

  public static invalidateCache(username: string): void {
    this.mediaCache.delete(username.toLowerCase());
  }

  private static async fetchMedia(identifier: string): Promise<{ icon_url: string | null; banner_url: string | null }> {
    const raw = await MongoMemberRepository.getRawMediaUrls(identifier).catch(() => null);
    const icon_url = raw?.icon_url && !raw.icon_url.startsWith('/members/') ? raw.icon_url : null;
    const banner_url = raw?.banner_url && !raw.banner_url.startsWith('/members/') ? raw.banner_url : null;
    return { icon_url, banner_url };
  }

  public static async getUserIcon(identifier: string): Promise<string | null> {
    const key = identifier.toLowerCase();
    const cached = this.mediaCache.get(key);
    if (cached && Date.now() - cached.cachedAt < 300000) return cached.icon_url;
    const media = await this.fetchMedia(identifier);
    this.mediaCache.set(key, { ...media, cachedAt: Date.now() });
    return media.icon_url;
  }

  public static async getUserBanner(identifier: string): Promise<string | null> {
    const key = identifier.toLowerCase();
    const cached = this.mediaCache.get(key);
    if (cached && Date.now() - cached.cachedAt < 300000) return cached.banner_url;
    const media = await this.fetchMedia(identifier);
    this.mediaCache.set(key, { ...media, cachedAt: Date.now() });
    return media.banner_url;
  }

  public static async applyMediaUpdate(
    field: 'icon' | 'banner',
    userId: string,
    action?: 'none' | 'update' | 'delete',
    file?: Express.Multer.File
  ): Promise<string | null | undefined> {
    if (!action || action === 'none') return undefined;
    const existing = await MongoMemberMediaRepository.getMediaMetadata(userId);
    const oldMeta = existing[field];

    if (action === 'update' && file) {
      const upload = await MediaStorageService.upload(file.buffer, 'oomfy/profiles');
      await MongoMemberMediaRepository.setMediaMetadata(userId, field, {
        url: upload.url,
        source: upload.source,
        cloudinary_public_id: upload.cloudinary_public_id,
        delete_url: upload.delete_url,
        imgbb_id: upload.imgbb_id,
      });
      if (upload.source === 'cloudinary' && upload.cloudinary_public_id) {
        MongoMediaMigrationRepository.enqueue({
          kind: field === 'icon' ? 'member_icon' : 'member_banner',
          entityId: userId,
          cloudinaryPublicId: upload.cloudinary_public_id,
          cloudinaryUrl: upload.url,
          sizeBytes: upload.bytes,
        }).catch(() => {});
      }
      if (oldMeta) MediaStorageService.delete(oldMeta).catch(() => {});
      return upload.url;
    }

    if (action === 'delete') {
      await MongoMemberMediaRepository.setMediaMetadata(userId, field, null);
      if (oldMeta) MediaStorageService.delete(oldMeta).catch(() => {});
      return null;
    }

    return undefined;
  }
}
