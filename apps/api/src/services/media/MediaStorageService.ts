import { StoredCloudinaryAssetRef } from '@oomfy/shared';
import { CloudinaryStorageAdapter } from '../../infrastructure/adapters/CloudinaryStorageAdapter.js';
import { ImgBBStorageAdapter } from '../../infrastructure/adapters/ImgBBStorageAdapter.js';
import { MongoMediaMigrationRepository } from '../../infrastructure/repositories/mongo/MongoMediaMigrationRepository.js';

export interface StoredMediaResult {
  url: string;
  source: 'cloudinary' | 'imgbb';
  bytes: number;
  cloudinary_public_id: string | null;
  delete_url: string | null;
  imgbb_id: string | null;
}

export interface MediaAssetReference {
  cloudinary_public_id?: string | null;
  cloudinary_public_ids?: StoredCloudinaryAssetRef[] | null;
  delete_url?: string | null;
  delete_urls?: string[] | null;
}

export class MediaStorageService {
  public static isConfigured(): boolean {
    return CloudinaryStorageAdapter.isConfigured() || ImgBBStorageAdapter.isConfigured();
  }

  public static async upload(imageBuffer: Buffer, folder = 'oomfy'): Promise<StoredMediaResult> {
    if (CloudinaryStorageAdapter.isConfigured()) {
      try {
        const res = await CloudinaryStorageAdapter.upload(imageBuffer, folder);
        return {
          url: res.url,
          source: 'cloudinary',
          bytes: res.bytes,
          cloudinary_public_id: res.public_id,
          delete_url: null,
          imgbb_id: null,
        };
      } catch (err: any) {
        if (!ImgBBStorageAdapter.isConfigured()) throw err;
        console.warn(`[MediaStorage] Fallo subida a Cloudinary (${err?.message || 'error'}), usando fallback ImgBB.`);
      }
    }

    const imgbb = await ImgBBStorageAdapter.upload(imageBuffer);
    return {
      url: imgbb.url,
      source: 'imgbb',
      bytes: imageBuffer.byteLength,
      cloudinary_public_id: null,
      delete_url: imgbb.delete_url,
      imgbb_id: imgbb.imgbb_id,
    };
  }

  public static async uploadVideo(videoBuffer: Buffer, folder = 'oomfy'): Promise<StoredMediaResult> {
    const res = await CloudinaryStorageAdapter.uploadVideo(videoBuffer, folder);
    return {
      url: res.url,
      source: 'cloudinary',
      bytes: res.bytes,
      cloudinary_public_id: res.public_id,
      delete_url: null,
      imgbb_id: null,
    };
  }

  public static async delete(ref?: MediaAssetReference | null): Promise<void> {
    if (!ref) return;
    const cloudAssets = new Map<string, 'image' | 'video'>();
    if (ref.cloudinary_public_id) cloudAssets.set(ref.cloudinary_public_id, 'image');
    for (const entry of ref.cloudinary_public_ids || []) {
      if (entry?.public_id) cloudAssets.set(entry.public_id, entry.resource_type === 'video' ? 'video' : 'image');
    }

    const deleteUrls = new Set<string>();
    if (ref.delete_url) deleteUrls.add(ref.delete_url);
    for (const u of ref.delete_urls || []) {
      if (u) deleteUrls.add(u);
    }

    const tasks: Promise<unknown>[] = [];
    for (const [publicId, resourceType] of cloudAssets.entries()) {
      tasks.push(
        MongoMediaMigrationRepository.cancelByPublicId(publicId).catch(() => {}),
        CloudinaryStorageAdapter.destroy(publicId, 10_000, resourceType).catch(() => false)
      );
    }
    for (const deleteUrl of deleteUrls) {
      tasks.push(ImgBBStorageAdapter.delete(deleteUrl).catch(() => {}));
    }
    await Promise.all(tasks);
  }
}
