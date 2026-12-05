import { Environment } from '../../config/Environment.js';
import { BadRequestError } from '../../errors/AppError.js';
import { ensureGifInfiniteLoop } from '../../utils/GifLoopNormalizer.js';
import { stripImageMetadata } from '../../utils/ImageMetadataStripper.js';
import { isSafePublicHttpUrl } from '../../utils/UrlSecurityHelper.js';

export interface ImgBBUploadResult {
  url: string;
  delete_url: string;
  imgbb_id: string;
}

export class ImgBBUploadError extends BadRequestError {
  public readonly httpStatus?: number;
  public readonly isRateLimited: boolean;
  public readonly isTimeout: boolean;

  constructor(message: string, opts?: { status?: number; isTimeout?: boolean }) {
    super(message);
    this.httpStatus = opts?.status;
    this.isTimeout = Boolean(opts?.isTimeout);
    this.isRateLimited = opts?.status === 429 || (opts?.status !== undefined && opts.status >= 500);
  }
}

export class ImgBBStorageAdapter {
  private static readonly UPLOAD_URL = 'https://api.imgbb.com/1/upload';

  public static isConfigured(): boolean {
    return Boolean(Environment.IMGBB_KEY);
  }

  private static async postForm(formData: FormData, timeoutMs: number): Promise<ImgBBUploadResult> {
    if (!Environment.IMGBB_KEY) {
      throw new ImgBBUploadError('ImgBB API Key no configurada en el servidor.');
    }

    let response: Response;
    try {
      response = await fetch(`${this.UPLOAD_URL}?key=${Environment.IMGBB_KEY}`, {
        method: 'POST',
        body: formData,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err: any) {
      const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      throw new ImgBBUploadError(err?.message || 'Error de conexión con ImgBB.', { isTimeout });
    }

    const data = (await response.json().catch(() => null)) as any;
    if (!response.ok || !data?.success) {
      const msg = data?.error?.message || `Error al subir la imagen a ImgBB (HTTP ${response.status}).`;
      throw new ImgBBUploadError(msg, { status: response.status });
    }

    return {
      url: data.data.image?.url || data.data.url || data.data.display_url,
      delete_url: data.data.delete_url,
      imgbb_id: data.data.id,
    };
  }

  public static async upload(imageBuffer: Buffer, timeoutMs = 15_000): Promise<ImgBBUploadResult> {
    const sanitized = ensureGifInfiniteLoop(stripImageMetadata(imageBuffer));
    const formData = new FormData();
    formData.append('image', sanitized.toString('base64'));
    return this.postForm(formData, timeoutMs);
  }

  public static async uploadFromUrl(imageUrl: string, timeoutMs = 25_000): Promise<ImgBBUploadResult> {
    const formData = new FormData();
    formData.append('image', imageUrl);
    return this.postForm(formData, timeoutMs);
  }

  public static async delete(deleteUrl?: string | null): Promise<void> {
    if (!deleteUrl) return;
    try {
      const parsed = await isSafePublicHttpUrl(deleteUrl);
      if (!parsed || parsed.protocol !== 'https:') return;
      const host = parsed.hostname.toLowerCase();
      if (host !== 'ibb.co' && !host.endsWith('.ibb.co')) return;
      await fetch(parsed.toString(), { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(5000) });
    } catch {
      /* ignore non-fatal remote cleanup failure */
    }
  }
}
