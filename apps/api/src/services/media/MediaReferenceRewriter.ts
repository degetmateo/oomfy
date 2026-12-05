import { MediaMigrationKind } from '@oomfy/shared';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../../infrastructure/repositories/mongo/MongoIdHelper.js';
import { MongoMemberMediaRepository } from '../../infrastructure/repositories/mongo/MongoMemberMediaRepository.js';
import { ProfileMediaService } from '../users/ProfileMediaService.js';
import { UserSyncService } from '../users/UserSyncService.js';

export interface RewrittenMediaTarget {
  url: string;
  delete_url: string;
  imgbb_id: string;
}

export class MediaReferenceRewriter {
  public static async rewrite(
    job: { kind: MediaMigrationKind; entity_id: any; cloudinary_url: string },
    imgbb: RewrittenMediaTarget
  ): Promise<{ stillReferenced: boolean }> {
    const entityId = String(job.entity_id);
    const db = MongoDatabase.getDb();

    if (job.kind === 'publication_image') {
      const pubCol = db.collection('publications');
      const exists = await pubCol.findOne(
        { $and: [MongoIdHelper.idFilter(entityId), { 'images.url': job.cloudinary_url }] },
        { projection: { _id: 1 } }
      );
      if (!exists) return { stillReferenced: false };
      const pubPatch = {
        'images.$[elem].url': imgbb.url,
        'images.$[elem].source': 'imgbb',
        'images.$[elem].delete_url': imgbb.delete_url,
        'images.$[elem].imgbb_id': imgbb.imgbb_id,
        'images.$[elem].cloudinary_public_id': null,
      };
      const targetPatch = {
        'target_publication.images.$[elem].url': imgbb.url,
        'target_publication.images.$[elem].source': 'imgbb',
        'target_publication.images.$[elem].cloudinary_public_id': null,
      };
      const filterOpt = { arrayFilters: [{ 'elem.url': job.cloudinary_url }] };
      await Promise.all([
        pubCol.updateMany({ ...MongoIdHelper.idFilter(entityId), 'images.url': job.cloudinary_url }, { $set: pubPatch }, filterOpt),
        pubCol.updateMany({ 'target_publication.images.url': job.cloudinary_url }, { $set: targetPatch }, filterOpt),
        db.collection('messages').updateMany(
          { 'quoted_publication.images.url': job.cloudinary_url },
          {
            $set: {
              'quoted_publication.images.$[elem].url': imgbb.url,
              'quoted_publication.images.$[elem].source': 'imgbb',
              'quoted_publication.images.$[elem].cloudinary_public_id': null,
            },
          },
          filterOpt
        ),
        db.collection('notifications').updateMany({ 'target_publication.images.url': job.cloudinary_url }, { $set: targetPatch }, filterOpt),
      ]);
      return { stillReferenced: true };
    }

    if (job.kind === 'member_icon' || job.kind === 'member_banner') {
      const field = job.kind === 'member_icon' ? 'icon' : 'banner';
      const member = await db.collection('members').findOne(MongoIdHelper.idFilter(entityId), {
        projection: { icon: 1, banner: 1, icon_url: 1, banner_url: 1, username: 1 },
      });
      const currentUrl = member?.[field]?.url || member?.[`${field}_url`];
      if (!member || currentUrl !== job.cloudinary_url) return { stillReferenced: false };
      await MongoMemberMediaRepository.setMediaMetadata(entityId, field, {
        url: imgbb.url,
        delete_url: imgbb.delete_url,
        source: 'imgbb',
        imgbb_id: imgbb.imgbb_id,
        cloudinary_public_id: null,
      });
      if (member.username) ProfileMediaService.invalidateCache(member.username);
      await UserSyncService.syncProfile(
        entityId,
        member.username || '',
        field === 'icon' ? { icon_url: imgbb.url } : { banner_url: imgbb.url }
      );
      return { stillReferenced: true };
    }

    if (job.kind === 'chat_media') {
      const msgCol = db.collection('messages');
      const msg = await msgCol.findOne(MongoIdHelper.idFilter(entityId), { projection: { _id: 1, media_urls: 1, media_meta: 1 } });
      if (!msg || !Array.isArray(msg.media_urls) || !msg.media_urls.includes(job.cloudinary_url)) {
        return { stillReferenced: false };
      }
      const hasMeta = Array.isArray(msg.media_meta) && msg.media_meta.length > 0;
      const metaSet = hasMeta
        ? {
            'media_meta.$[m].url': imgbb.url,
            'media_meta.$[m].source': 'imgbb',
            'media_meta.$[m].delete_url': imgbb.delete_url,
            'media_meta.$[m].imgbb_id': imgbb.imgbb_id,
            'media_meta.$[m].cloudinary_public_id': null,
          }
        : {};
      await msgCol.updateOne(
        MongoIdHelper.idFilter(entityId),
        { $set: { 'media_urls.$[u]': imgbb.url, ...metaSet } },
        { arrayFilters: [{ u: job.cloudinary_url }, ...(hasMeta ? [{ 'm.url': job.cloudinary_url }] : [])] }
      );
      return { stillReferenced: true };
    }

    const emoteCol = db.collection('emotes');
    const count = await emoteCol.countDocuments({ image_url: job.cloudinary_url });
    if (count === 0) return { stillReferenced: false };
    await emoteCol.updateMany(
      { image_url: job.cloudinary_url },
      { $set: { image_url: imgbb.url, source: 'imgbb', cloudinary_public_id: null } }
    );
    await emoteCol.updateOne(MongoIdHelper.idFilter(entityId), { $set: { delete_url: imgbb.delete_url } });
    return { stillReferenced: true };
  }
}
