import { MediaItem, MediaVariants, MediaWarning, StoredCloudinaryAssetRef } from '@oomfy/shared';
import { CloudinaryStorageAdapter } from '../../infrastructure/adapters/CloudinaryStorageAdapter.js';
import { GifVideoProcessorService } from './GifVideoProcessorService.js';
import { ImageProcessorService } from './ImageProcessorService.js';
import { MediaFileValidator } from './MediaFileValidator.js';
import { MediaStorageService, StoredMediaResult } from './MediaStorageService.js';

function collectRollbackRef(results: Array<{ res: StoredMediaResult; type: 'image' | 'video' }>) {
  return {
    cloudinary_public_ids: results
      .filter((r) => r.res.cloudinary_public_id)
      .map((r) => ({ public_id: r.res.cloudinary_public_id!, resource_type: r.type })),
    delete_urls: results.map((r) => r.res.delete_url).filter((u): u is string => Boolean(u)),
  };
}

export class MediaPipelineService {
  private static async processImage(
    rawBuffer: Buffer,
    folder: string,
    index: number,
    warning?: MediaWarning
  ): Promise<MediaItem> {
    const processed = await ImageProcessorService.processStaticImage(rawBuffer);
    const uploaded: Array<{ keys: ('thumb' | 'feed' | 'large')[]; res: StoredMediaResult }> = [];

    try {
      for (const item of processed.uploads) {
        const res = await MediaStorageService.upload(item.buffer, folder);
        uploaded.push({ keys: item.keys, res });
      }
    } catch (err) {
      await MediaStorageService.delete(collectRollbackRef(uploaded.map((u) => ({ res: u.res, type: 'image' }))));
      throw err;
    }

    const variants: MediaVariants = {};
    let feedResult = uploaded[uploaded.length - 1].res;
    const cloudRefs: StoredCloudinaryAssetRef[] = [];
    const deleteUrls: string[] = [];

    for (const entry of uploaded) {
      for (const key of entry.keys) variants[key] = entry.res.url;
      if (entry.keys.includes('feed')) feedResult = entry.res;
      if (entry.res.cloudinary_public_id) {
        cloudRefs.push({ public_id: entry.res.cloudinary_public_id, resource_type: 'image' });
      }
      if (entry.res.delete_url) deleteUrls.push(entry.res.delete_url);
    }

    return {
      url: variants.feed || feedResult.url,
      source: feedResult.source,
      index,
      type: 'image',
      variants,
      width: processed.width,
      height: processed.height,
      aspectRatio: processed.aspectRatio,
      ...(warning ? { warning } : {}),
      cloudinary_public_id: feedResult.cloudinary_public_id,
      ...(cloudRefs.length > 0 ? { cloudinary_public_ids: cloudRefs } : {}),
      delete_url: feedResult.delete_url,
      ...(deleteUrls.length > 0 ? { delete_urls: deleteUrls } : {}),
      imgbb_id: feedResult.imgbb_id,
      bytes: processed.uploads.reduce((acc, u) => acc + u.bytes, 0),
    };
  }

  private static async processGif(
    rawBuffer: Buffer,
    folder: string,
    index: number,
    warning?: MediaWarning
  ): Promise<MediaItem> {
    if (!CloudinaryStorageAdapter.isConfigured()) {
      const poster = await ImageProcessorService.extractGifPoster(rawBuffer).catch(() => null);
      const upload = await MediaStorageService.upload(rawBuffer, folder);
      return {
        url: upload.url,
        source: upload.source,
        index,
        is_gif: true,
        ...(poster ? { width: poster.width, height: poster.height, aspectRatio: poster.aspectRatio } : {}),
        ...(warning ? { warning } : {}),
        cloudinary_public_id: upload.cloudinary_public_id,
        delete_url: upload.delete_url,
        imgbb_id: upload.imgbb_id,
        bytes: upload.bytes,
      };
    }

    const processed = await GifVideoProcessorService.processGif(rawBuffer);
    const uploaded: Array<{ res: StoredMediaResult; type: 'image' | 'video' }> = [];

    try {
      const [mp4, poster] = await Promise.all([
        MediaStorageService.uploadVideo(processed.mp4Buffer, folder).then((res) => {
          uploaded.push({ res, type: 'video' });
          return res;
        }),
        MediaStorageService.upload(processed.posterBuffer, folder).then((res) => {
          uploaded.push({ res, type: 'image' });
          return res;
        }),
      ]);

      const cloudRefs: StoredCloudinaryAssetRef[] = [];
      if (mp4.cloudinary_public_id) cloudRefs.push({ public_id: mp4.cloudinary_public_id, resource_type: 'video' });
      if (poster.cloudinary_public_id) cloudRefs.push({ public_id: poster.cloudinary_public_id, resource_type: 'image' });
      const deleteUrls = poster.delete_url ? [poster.delete_url] : [];

      return {
        url: mp4.url,
        source: 'cloudinary',
        index,
        type: 'gif_video',
        variants: { mp4: mp4.url, poster: poster.url },
        width: processed.width,
        height: processed.height,
        aspectRatio: processed.aspectRatio,
        is_gif: true,
        ...(warning ? { warning } : {}),
        cloudinary_public_id: null,
        ...(cloudRefs.length > 0 ? { cloudinary_public_ids: cloudRefs } : {}),
        ...(deleteUrls.length > 0 ? { delete_urls: deleteUrls } : {}),
        bytes: mp4.bytes + poster.bytes,
      };
    } catch (err) {
      await MediaStorageService.delete(collectRollbackRef(uploaded));
      throw err;
    }
  }

  public static async processAndUpload(
    rawBuffer: Buffer,
    options: { folder: string; index: number; warning?: MediaWarning }
  ): Promise<MediaItem> {
    const validated = await MediaFileValidator.validate(rawBuffer);
    if (validated.kind === 'gif') {
      return this.processGif(rawBuffer, options.folder, options.index, options.warning);
    }
    return this.processImage(rawBuffer, options.folder, options.index, options.warning);
  }
}
