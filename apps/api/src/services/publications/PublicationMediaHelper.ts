import { MediaItem, MediaWarning } from '@oomfy/shared';
import { MediaStorageService } from '../media/MediaStorageService.js';
import { isGifBuffer } from '../../utils/GifLoopNormalizer.js';

function normalizeWarning(value: unknown): MediaWarning | undefined {
  return value === 'spoiler' || value === 'sensitive' ? value : undefined;
}

export class PublicationMediaHelper {
  public static parseTenorList(rawTenor: unknown): Array<{ src?: string; index?: number; warning?: MediaWarning | null }> {
    if (typeof rawTenor === 'string') {
      try {
        return JSON.parse(rawTenor);
      } catch {
        return [];
      }
    }
    return Array.isArray(rawTenor) ? rawTenor : [];
  }

  public static parseImageWarnings(rawWarnings: unknown): Array<MediaWarning | null> {
    if (typeof rawWarnings === 'string') {
      try {
        const parsed = JSON.parse(rawWarnings);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return Array.isArray(rawWarnings) ? rawWarnings : [];
  }

  public static async buildMediaItems(
    imageFiles: Express.Multer.File[],
    tenorList: Array<{ src?: string; index?: number; warning?: MediaWarning | null }>,
    imageWarnings: Array<MediaWarning | null> = []
  ): Promise<MediaItem[]> {
    const uploadedItems = await Promise.all(
      imageFiles.slice(0, 4).map(async (file, i): Promise<MediaItem> => {
        const isGif = isGifBuffer(file.buffer) || file.mimetype === 'image/gif';
        const warning = normalizeWarning(imageWarnings[i]);
        const upload = await MediaStorageService.upload(file.buffer, 'oomfy/publications');
        return {
          url: upload.url,
          source: upload.source,
          index: i,
          ...(warning ? { warning } : {}),
          ...(isGif ? { is_gif: true } : {}),
          cloudinary_public_id: upload.cloudinary_public_id,
          delete_url: upload.delete_url,
          imgbb_id: upload.imgbb_id,
          bytes: upload.bytes,
        };
      })
    );
    const mediaItems: MediaItem[] = [...uploadedItems];
    for (const t of tenorList) {
      if (t && typeof t.src === 'string' && t.src.trim().length > 0) {
        const warning = normalizeWarning(t.warning);
        mediaItems.push({
          url: t.src.trim(),
          source: 'tenor',
          index: t.index ?? 0,
          is_gif: true,
          ...(warning ? { warning } : {}),
        });
      }
    }
    return mediaItems.slice(0, 4);
  }
}

