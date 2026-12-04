import { UserImageMetadata } from '@oomfy/shared';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';
import { MongoIdHelper } from './MongoIdHelper.js';

export class MongoMemberMediaRepository {
  private static getCollection() {
    return MongoDatabase.getDb().collection<any>('members');
  }

  public static async getMediaMetadata(userId: string): Promise<{
    icon: UserImageMetadata | null;
    banner: UserImageMetadata | null;
  }> {
    const doc = await this.getCollection().findOne(MongoIdHelper.idFilter(userId), {
      projection: { icon: 1, banner: 1, icon_url: 1, banner_url: 1 },
    });
    const icon = doc?.icon?.url || doc?.icon_url
      ? {
          url: doc?.icon?.url || doc?.icon_url || null,
          delete_url: doc?.icon?.delete_url || null,
          source: doc?.icon?.source || null,
          imgbb_id: doc?.icon?.imgbb_id || null,
        }
      : doc?.icon?.delete_url
        ? { url: null, delete_url: doc.icon.delete_url, source: doc.icon.source || null, imgbb_id: doc.icon.imgbb_id || null }
        : null;
    const banner = doc?.banner?.url || doc?.banner_url
      ? {
          url: doc?.banner?.url || doc?.banner_url || null,
          delete_url: doc?.banner?.delete_url || null,
          source: doc?.banner?.source || null,
          imgbb_id: doc?.banner?.imgbb_id || null,
        }
      : doc?.banner?.delete_url
        ? { url: null, delete_url: doc.banner.delete_url, source: doc.banner.source || null, imgbb_id: doc.banner.imgbb_id || null }
        : null;
    return { icon, banner };
  }

  public static async setMediaMetadata(
    userId: string,
    field: 'icon' | 'banner',
    meta: UserImageMetadata | null
  ): Promise<void> {
    const urlField = `${field}_url`;
    await this.getCollection().updateOne(MongoIdHelper.idFilter(userId), {
      $set: {
        [field]: meta,
        [urlField]: meta?.url ?? null,
      },
    });
  }
}
