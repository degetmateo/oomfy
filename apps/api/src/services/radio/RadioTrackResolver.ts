import { v4 as uuidv4 } from 'uuid';
import { RadioProvider, RadioTrack } from '@oomfy/shared';
import { BadRequestError } from '../../errors/AppError.js';
import { extractYouTubeVideoId, SocialOEmbedAdapter } from '../../infrastructure/adapters/SocialOEmbedAdapter.js';

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export interface ResolveRadioTrackInput {
  urlOrId: string;
  provider?: RadioProvider;
  title?: string;
  durationMs?: number;
  addedBy: string;
  addedByUsername: string;
}

export class RadioTrackResolver {
  public static extractTrackId(provider: RadioProvider, raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (provider === 'youtube') {
      if (YOUTUBE_ID_RE.test(trimmed)) return trimmed;
      return extractYouTubeVideoId(trimmed);
    }
    return null;
  }

  public static async resolve(input: ResolveRadioTrackInput): Promise<RadioTrack> {
    const provider: RadioProvider = input.provider ?? 'youtube';
    if (provider !== 'youtube') {
      throw new BadRequestError(`El proveedor "${provider}" aún no está habilitado en este MVP; usa enlaces de YouTube.`);
    }

    const trackId = this.extractTrackId(provider, input.urlOrId);
    if (!trackId) {
      throw new BadRequestError('URL o identificador de YouTube inválido.');
    }

    let title = input.title?.trim() || '';
    let authorName: string | undefined;
    let thumbnailUrl = `https://i.ytimg.com/vi/${trackId}/hqdefault.jpg`;

    if (!title && process.env.VITEST !== 'true') {
      const canonicalUrl = `https://www.youtube.com/watch?v=${trackId}`;
      const meta = await SocialOEmbedAdapter.fetchYouTube(canonicalUrl).catch(() => null);
      if (meta) {
        if (meta.title && meta.title !== 'Video de YouTube') title = meta.title;
        if (meta.author_name) authorName = meta.author_name;
        if (meta.thumbnail_url) thumbnailUrl = meta.thumbnail_url;
      }
    }

    return {
      id: uuidv4(),
      trackId,
      provider,
      title: title || `YouTube (${trackId})`,
      authorName,
      thumbnailUrl,
      durationMs: Math.max(0, Math.round(input.durationMs ?? 0)),
      addedBy: input.addedBy,
      addedByUsername: input.addedByUsername,
      addedAt: Date.now(),
    };
  }
}
