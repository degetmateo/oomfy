import { fileTypeFromBuffer } from 'file-type';
import { LIMITS } from '@oomfy/shared';
import { BadRequestError } from '../../errors/AppError.js';

export type ValidatedMediaKind = 'image' | 'gif';

export interface ValidatedMediaFile {
  kind: ValidatedMediaKind;
  ext: 'jpg' | 'png' | 'webp' | 'heic' | 'gif';
  mime: string;
  bytes: number;
}

const EXT_TO_CANONICAL = new Map<string, { kind: ValidatedMediaKind; ext: ValidatedMediaFile['ext'] }>([
  ['jpg', { kind: 'image', ext: 'jpg' }],
  ['jpeg', { kind: 'image', ext: 'jpg' }],
  ['png', { kind: 'image', ext: 'png' }],
  ['webp', { kind: 'image', ext: 'webp' }],
  ['heic', { kind: 'image', ext: 'heic' }],
  ['heif', { kind: 'image', ext: 'heic' }],
  ['gif', { kind: 'gif', ext: 'gif' }],
]);

const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/gif',
]);

export class MediaFileValidator {
  public static async validate(
    buffer: Buffer,
    options?: { maxBytes?: number; allowGif?: boolean }
  ): Promise<ValidatedMediaFile> {
    if (!Buffer.isBuffer(buffer) || buffer.byteLength === 0) {
      throw new BadRequestError('Archivo vacío o inválido.');
    }

    const detected = await fileTypeFromBuffer(buffer);
    const canonical = detected ? EXT_TO_CANONICAL.get(detected.ext) : undefined;
    if (!detected || !canonical || !ALLOWED_MIMES.has(detected.mime)) {
      throw new BadRequestError('Formato no permitido. Usa JPG, PNG, WEBP, HEIC o GIF válidos.');
    }

    if (options?.allowGif === false && canonical.kind === 'gif') {
      throw new BadRequestError('No se permiten GIFs animados en este campo.');
    }

    const defaultLimit =
      canonical.kind === 'gif' ? LIMITS.MEDIA_GIF_MAX_BYTES : LIMITS.MEDIA_IMAGE_MAX_BYTES;
    const maxBytes = options?.maxBytes ?? defaultLimit;

    if (buffer.byteLength > maxBytes) {
      const limitMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
      throw new BadRequestError(`El archivo supera el límite máximo permitido (${limitMb} MB).`);
    }

    return {
      kind: canonical.kind,
      ext: canonical.ext,
      mime: detected.mime,
      bytes: buffer.byteLength,
    };
  }
}
