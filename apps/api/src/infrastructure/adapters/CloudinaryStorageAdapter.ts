import crypto from 'crypto';
import { Environment } from '../../config/Environment.js';
import { BadRequestError } from '../../errors/AppError.js';
import { ensureGifInfiniteLoop } from '../../utils/GifLoopNormalizer.js';
import { stripImageMetadata } from '../../utils/ImageMetadataStripper.js';

export type CloudinaryResourceType = 'image' | 'video';

export interface CloudinaryUploadResult {
  url: string;
  public_id: string;
  bytes: number;
}

export class CloudinaryStorageAdapter {
  public static isConfigured(): boolean {
    return Boolean(
      Environment.CLOUDINARY_CLOUD_NAME &&
        Environment.CLOUDINARY_API_KEY &&
        Environment.CLOUDINARY_API_SECRET
    );
  }

  public static signParams(params: Record<string, string | number | undefined | null>): string {
    const payload = Object.entries(params)
      .filter(([, value]) => value !== undefined && value !== null && String(value) !== '')
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key}=${value}`)
      .join('&');

    return crypto
      .createHash('sha1')
      .update(`${payload}${Environment.CLOUDINARY_API_SECRET}`)
      .digest('hex');
  }

  private static async uploadAsset(
    buffer: Buffer,
    folder: string,
    timeoutMs: number,
    resourceType: CloudinaryResourceType
  ): Promise<CloudinaryUploadResult> {
    if (!this.isConfigured()) {
      throw new BadRequestError('Credenciales de Cloudinary no configuradas en el servidor.');
    }

    const payloadBuffer =
      resourceType === 'image' ? ensureGifInfiniteLoop(stripImageMetadata(buffer)) : buffer;
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = this.signParams({ folder, timestamp });

    const formData = new FormData();
    const blob =
      resourceType === 'video'
        ? new Blob([new Uint8Array(payloadBuffer)], { type: 'video/mp4' })
        : new Blob([new Uint8Array(payloadBuffer)]);
    formData.append('file', blob, resourceType === 'video' ? 'upload.mp4' : 'upload');
    formData.append('folder', folder);
    formData.append('timestamp', String(timestamp));
    formData.append('api_key', Environment.CLOUDINARY_API_KEY);
    formData.append('signature', signature);

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${Environment.CLOUDINARY_CLOUD_NAME}/${resourceType}/upload`,
      { method: 'POST', body: formData, signal: AbortSignal.timeout(timeoutMs) }
    );

    const data = (await response.json().catch(() => null)) as any;
    if (!response.ok || !data?.secure_url || !data?.public_id) {
      const reason = data?.error?.message || `HTTP ${response.status}`;
      throw new BadRequestError(`Error al subir archivo a Cloudinary: ${reason}`);
    }

    return {
      url: String(data.secure_url),
      public_id: String(data.public_id),
      bytes: Number(data.bytes) || payloadBuffer.byteLength,
    };
  }

  public static upload(imageBuffer: Buffer, folder = 'oomfy', timeoutMs = 15_000): Promise<CloudinaryUploadResult> {
    return this.uploadAsset(imageBuffer, folder, timeoutMs, 'image');
  }

  public static uploadVideo(videoBuffer: Buffer, folder = 'oomfy', timeoutMs = 25_000): Promise<CloudinaryUploadResult> {
    return this.uploadAsset(videoBuffer, folder, timeoutMs, 'video');
  }

  public static async destroy(
    publicId?: string | null,
    timeoutMs = 10_000,
    resourceType: CloudinaryResourceType = 'image'
  ): Promise<boolean> {
    if (!publicId || !this.isConfigured()) return false;
    try {
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = this.signParams({ invalidate: 'true', public_id: publicId, timestamp });
      const formData = new FormData();
      formData.append('public_id', publicId);
      formData.append('invalidate', 'true');
      formData.append('timestamp', String(timestamp));
      formData.append('api_key', Environment.CLOUDINARY_API_KEY);
      formData.append('signature', signature);
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${Environment.CLOUDINARY_CLOUD_NAME}/${resourceType}/destroy`,
        { method: 'POST', body: formData, signal: AbortSignal.timeout(timeoutMs) }
      );
      const data = (await response.json().catch(() => null)) as any;
      return response.ok && (data?.result === 'ok' || data?.result === 'not found');
    } catch {
      return false;
    }
  }
}
