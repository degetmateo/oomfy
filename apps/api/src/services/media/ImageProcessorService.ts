import sharp from 'sharp';
import { LIMITS } from '@oomfy/shared';
import { BadRequestError } from '../../errors/AppError.js';

export type ImageVariantKey = 'thumb' | 'feed' | 'large';

export interface ProcessedVariantUpload {
  keys: ImageVariantKey[];
  buffer: Buffer;
  width: number;
  height: number;
  bytes: number;
}

export interface ProcessedImageResult {
  type: 'image';
  uploads: ProcessedVariantUpload[];
  width: number;
  height: number;
  aspectRatio: number;
}

export interface GifPosterResult {
  buffer: Buffer;
  width: number;
  height: number;
  bytes: number;
  aspectRatio: number;
}

const VARIANT_TARGETS: Array<{ key: ImageVariantKey; width: number }> = [
  { key: 'thumb', width: LIMITS.MEDIA_THUMB_WIDTH },
  { key: 'feed', width: LIMITS.MEDIA_FEED_WIDTH },
  { key: 'large', width: LIMITS.MEDIA_LARGE_WIDTH },
];

export class ImageProcessorService {
  public static async processStaticImage(buffer: Buffer): Promise<ProcessedImageResult> {
    try {
      const meta = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
      if (!meta.width || !meta.height) {
        throw new BadRequestError('No se pudieron leer las dimensiones de la imagen.');
      }

      const swapped = (meta.orientation ?? 1) >= 5;
      const sourceWidth = swapped ? meta.height : meta.width;

      const grouped = new Map<number, ImageVariantKey[]>();
      for (const target of VARIANT_TARGETS) {
        const effectiveWidth = Math.min(sourceWidth, target.width);
        const list = grouped.get(effectiveWidth) || [];
        list.push(target.key);
        grouped.set(effectiveWidth, list);
      }

      const uploads = await Promise.all(
        Array.from(grouped.entries()).map(async ([effectiveWidth, keys]): Promise<ProcessedVariantUpload> => {
          const { data, info } = await sharp(buffer, { limitInputPixels: 40_000_000 })
            .rotate()
            .resize({ width: effectiveWidth, withoutEnlargement: true, fit: 'inside' })
            .webp({ quality: LIMITS.MEDIA_WEBP_QUALITY, effort: 4 })
            .toBuffer({ resolveWithObject: true });

          return {
            keys,
            buffer: data,
            width: info.width,
            height: info.height,
            bytes: data.byteLength,
          };
        })
      );

      const feedUpload = uploads.find((u) => u.keys.includes('feed')) || uploads[uploads.length - 1];
      const aspectRatio = feedUpload.height > 0 ? Number((feedUpload.width / feedUpload.height).toFixed(4)) : 1;

      return {
        type: 'image',
        uploads,
        width: feedUpload.width,
        height: feedUpload.height,
        aspectRatio,
      };
    } catch (err) {
      if (err instanceof BadRequestError) throw err;
      throw new BadRequestError('No se pudo procesar la imagen. Verifica el formato o que no esté dañada.');
    }
  }

  public static async extractGifPoster(gifBuffer: Buffer): Promise<GifPosterResult> {
    try {
      const { data, info } = await sharp(gifBuffer, {
        animated: false,
        page: 0,
        limitInputPixels: 40_000_000,
      })
        .resize({ width: LIMITS.MEDIA_FEED_WIDTH, withoutEnlargement: true, fit: 'inside' })
        .webp({ quality: LIMITS.MEDIA_WEBP_QUALITY, effort: 4 })
        .toBuffer({ resolveWithObject: true });

      return {
        buffer: data,
        width: info.width,
        height: info.height,
        bytes: data.byteLength,
        aspectRatio: info.height > 0 ? Number((info.width / info.height).toFixed(4)) : 1,
      };
    } catch (err) {
      if (err instanceof BadRequestError) throw err;
      throw new BadRequestError('No se pudo extraer la portada del GIF.');
    }
  }
}
