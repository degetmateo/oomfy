import { describe, it, expect, vi, beforeEach } from 'vitest';
import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import sharp from 'sharp';
import { fileTypeFromBuffer } from 'file-type';
import { LIMITS } from '@oomfy/shared';
import { MediaFileValidator } from '../src/services/media/MediaFileValidator.js';
import { ImageProcessorService } from '../src/services/media/ImageProcessorService.js';
import { GifVideoProcessorService } from '../src/services/media/GifVideoProcessorService.js';
import { MediaPipelineService } from '../src/services/media/MediaPipelineService.js';
import { MediaStorageService } from '../src/services/media/MediaStorageService.js';
import { CloudinaryStorageAdapter } from '../src/infrastructure/adapters/CloudinaryStorageAdapter.js';
import { PublicationMediaSanitizer } from '../src/infrastructure/repositories/mongo/PublicationMediaSanitizer.js';

const execFileAsync = promisify(execFile);

async function createAnimatedOddGif(): Promise<Buffer> {
  const ffmpeg = GifVideoProcessorService.resolveFfmpegPath();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'oomfy-test-gif-src-'));
  const out = path.join(dir, 'anim.gif');
  try {
    await execFileAsync(ffmpeg, [
      '-y', '-f', 'lavfi', '-i', 'testsrc=duration=0.4:size=121x91:rate=5',
      '-loop', '0', out,
    ], { timeout: 15_000 });
    return await fs.readFile(out);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

describe('Media Upload Validation, Responsive WebP & GIF-to-MP4 Pipeline', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('validates real magic bytes for JPG, PNG, WebP, GIF, and HEIC while rejecting spoofed payloads and oversized files', async () => {
    const jpg = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#112233' } }).jpeg().toBuffer();
    const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#112233' } }).png().toBuffer();
    const webp = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#112233' } }).webp().toBuffer();
    const gif = await sharp({ create: { width: 16, height: 16, channels: 4, background: '#112233' } }).gif().toBuffer();
    // ISO BMFF ftyp heic header
    const heic = Buffer.from([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
      0x68, 0x65, 0x69, 0x63, 0x00, 0x00, 0x00, 0x00,
      0x6d, 0x69, 0x66, 0x31, 0x68, 0x65, 0x69, 0x63,
    ]);

    expect((await MediaFileValidator.validate(jpg)).kind).toBe('image');
    expect((await MediaFileValidator.validate(png)).ext).toBe('png');
    expect((await MediaFileValidator.validate(webp)).ext).toBe('webp');
    expect((await MediaFileValidator.validate(gif)).kind).toBe('gif');
    expect((await MediaFileValidator.validate(heic)).ext).toBe('heic');

    await expect(MediaFileValidator.validate(Buffer.from('<script>alert(1)</script>'))).rejects.toThrow('Formato no permitido');
    await expect(MediaFileValidator.validate(Buffer.alloc(0))).rejects.toThrow('Archivo vacío');
    await expect(MediaFileValidator.validate(jpg, { maxBytes: 10 })).rejects.toThrow('límite máximo');
    await expect(MediaFileValidator.validate(gif, { allowGif: false })).rejects.toThrow('No se permiten GIFs');
  });

  it('converts JPEG to WebP, applies EXIF orientation, strips EXIF/GPS metadata, and avoids upscaling small images', async () => {
    // 2500x1200 with EXIF Orientation=6 (90 deg CW -> portrait 1200x2500) + sensitive GPS string
    const rawJpegWithExif = await sharp({
      create: { width: 2500, height: 1200, channels: 3, background: '#00dc65' },
    })
      .jpeg()
      .withMetadata({
        orientation: 6,
        exif: {
          IFD0: {
            ImageDescription: 'GPS_SECRET_COORDINATES_34S_58W',
          },
        },
      })
      .toBuffer();

    expect(rawJpegWithExif.includes(Buffer.from('GPS_SECRET_COORDINATES_34S_58W'))).toBe(true);

    const largeRes = await ImageProcessorService.processStaticImage(rawJpegWithExif);
    expect(largeRes.uploads).toHaveLength(3);
    expect(largeRes.uploads.map((u) => [u.keys, u.width])).toEqual([
      [['thumb'], LIMITS.MEDIA_THUMB_WIDTH],
      [['feed'], LIMITS.MEDIA_FEED_WIDTH],
      [['large'], 1200],
    ]);
    // Orientation=6 rotated 2500x1200 -> 1200x2500 (portrait, width < height)
    expect(largeRes.width).toBe(1080);
    expect(largeRes.height).toBeGreaterThan(largeRes.width);
    expect(largeRes.aspectRatio).toBeCloseTo(1080 / largeRes.height, 3);

    for (const u of largeRes.uploads) {
      const detected = await fileTypeFromBuffer(u.buffer);
      expect(detected?.mime).toBe('image/webp');
      const meta = await sharp(u.buffer).metadata();
      expect(meta.exif).toBeUndefined();
      expect(u.buffer.includes(Buffer.from('GPS_SECRET_COORDINATES_34S_58W'))).toBe(false);
    }

    // Small 200x100 image -> deduplicated to 1 upload without upscaling
    const smallPng = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#ffffff' } }).png().toBuffer();
    const smallRes = await ImageProcessorService.processStaticImage(smallPng);
    expect(smallRes.uploads).toHaveLength(1);
    expect(smallRes.uploads[0].keys).toEqual(['thumb', 'feed', 'large']);
    expect(smallRes.width).toBe(200);
    expect(smallRes.height).toBe(100);
  });

  it('converts animated GIF (even odd dimensions) into H.264 MP4 + WebP poster via ffmpeg and cleans temp files', async () => {
    const gifBuf = await createAnimatedOddGif();
    const beforeTmp = new Set((await fs.readdir(os.tmpdir())).filter((n) => n.startsWith('oomfy-gif-')));

    const processed = await GifVideoProcessorService.processGif(gifBuf);
    expect(processed.type).toBe('gif_video');
    expect(processed.width).toBe(121);
    expect(processed.height).toBe(91);
    expect(processed.aspectRatio).toBeCloseTo(121 / 91, 3);

    const mp4Type = await fileTypeFromBuffer(processed.mp4Buffer);
    expect(mp4Type?.mime).toBe('video/mp4');
    const posterType = await fileTypeFromBuffer(processed.posterBuffer);
    expect(posterType?.mime).toBe('image/webp');

    const afterTmp = (await fs.readdir(os.tmpdir())).filter((n) => n.startsWith('oomfy-gif-') && !beforeTmp.has(n));
    expect(afterTmp).toHaveLength(0);
  });

  it('uploads gif_video and static image variants via MediaPipelineService, sanitizes output, and deletes all assets', async () => {
    vi.spyOn(CloudinaryStorageAdapter, 'isConfigured').mockReturnValue(true);
    let seq = 0;
    vi.spyOn(MediaStorageService, 'upload').mockImplementation(async (buf) => {
      seq += 1;
      return {
        url: `https://res.cloudinary.com/demo/image/upload/v1/asset_${seq}.webp`,
        source: 'cloudinary',
        bytes: buf.byteLength,
        cloudinary_public_id: `pub_img_${seq}`,
        delete_url: null,
        imgbb_id: null,
      };
    });
    vi.spyOn(MediaStorageService, 'uploadVideo').mockImplementation(async (buf) => ({
      url: 'https://res.cloudinary.com/demo/video/upload/v1/anim.mp4',
      source: 'cloudinary',
      bytes: buf.byteLength,
      cloudinary_public_id: 'pub_vid_1',
      delete_url: null,
      imgbb_id: null,
    }));
    const destroySpy = vi.spyOn(CloudinaryStorageAdapter, 'destroy').mockResolvedValue(true);

    const gifBuf = await createAnimatedOddGif();
    const gifItem = await MediaPipelineService.processAndUpload(gifBuf, {
      folder: 'oomfy/publications',
      index: 0,
      warning: 'spoiler',
    });

    expect(gifItem.type).toBe('gif_video');
    expect(gifItem.variants).toEqual({
      mp4: 'https://res.cloudinary.com/demo/video/upload/v1/anim.mp4',
      poster: 'https://res.cloudinary.com/demo/image/upload/v1/asset_1.webp',
    });
    expect(gifItem.cloudinary_public_id).toBeNull();
    expect(gifItem.cloudinary_public_ids).toEqual([
      { public_id: 'pub_vid_1', resource_type: 'video' },
      { public_id: 'pub_img_1', resource_type: 'image' },
    ]);

    const sanitized = PublicationMediaSanitizer.sanitizeImages([gifItem]);
    expect(sanitized[0]).toEqual({
      url: 'https://res.cloudinary.com/demo/video/upload/v1/anim.mp4',
      source: 'cloudinary',
      index: 0,
      type: 'gif_video',
      variants: {
        mp4: 'https://res.cloudinary.com/demo/video/upload/v1/anim.mp4',
        poster: 'https://res.cloudinary.com/demo/image/upload/v1/asset_1.webp',
      },
      width: 121,
      height: 91,
      aspectRatio: expect.any(Number),
      warning: 'spoiler',
      is_gif: true,
    });

    await MediaStorageService.delete(gifItem);
    expect(destroySpy).toHaveBeenCalledWith('pub_vid_1', 10_000, 'video');
    expect(destroySpy).toHaveBeenCalledWith('pub_img_1', 10_000, 'image');
  });
});
