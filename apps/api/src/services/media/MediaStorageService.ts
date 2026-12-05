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
  delete_url?: string | null;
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

  public static async delete(ref?: MediaAssetReference | null): Promise<void> {
    if (!ref) return;
    const tasks: Promise<unknown>[] = [];
    if (ref.cloudinary_public_id) {
      tasks.push(
        MongoMediaMigrationRepository.cancelByPublicId(ref.cloudinary_public_id).catch(() => {}),
        CloudinaryStorageAdapter.destroy(ref.cloudinary_public_id).catch(() => false)
      );
    }
    if (ref.delete_url) {
      tasks.push(ImgBBStorageAdapter.delete(ref.delete_url).catch(() => {}));
    }
    await Promise.all(tasks);
  }
}
