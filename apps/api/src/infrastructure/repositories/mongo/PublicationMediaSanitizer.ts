import { MediaItem, MediaVariants } from '@oomfy/shared';
import {
  isHttpUrl,
  normalizeSafeVideoMimeType,
  sanitizeDirectVideoHttpsUrl,
  toSafeHttpsAssetUrl,
} from '../../../utils/UrlSecurityHelper.js';

export function normalizeAssetUrl(raw?: string | null): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  return toSafeHttpsAssetUrl(trimmed);
}

function sanitizeIframeUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:') return undefined;
    const host = u.hostname.toLowerCase();
    if (host === 'open.spotify.com' && u.pathname.startsWith('/embed/')) return u.toString();
    if (host === 'www.youtube-nocookie.com' && /^\/embed\/[a-zA-Z0-9_-]{11}$/.test(u.pathname)) return u.toString();
    return undefined;
  } catch {
    return undefined;
  }
}

const VARIANT_KEYS: Array<keyof MediaVariants> = ['thumb', 'feed', 'large', 'mp4', 'webm', 'poster'];

function sanitizeVariants(raw: any): MediaVariants | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: MediaVariants = {};
  let hasAny = false;
  for (const key of VARIANT_KEYS) {
    const safe = normalizeAssetUrl(raw[key]);
    if (safe) {
      out[key] = safe;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

const isPositiveNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

export class PublicationMediaSanitizer {
  public static sanitizeEmbeds(rawEmbeds?: any[]): any[] {
    return (rawEmbeds || [])
      .filter((emb) => emb && typeof emb.url === 'string' && isHttpUrl(emb.url))
      .map((emb) => {
        if (emb.type === 'video') {
          const mediaUrl = sanitizeDirectVideoHttpsUrl(emb.media_url || emb.url);
          if (!mediaUrl) return null;
          const safeMime = normalizeSafeVideoMimeType(emb.mime_type);
          return {
            type: 'video',
            url: emb.url,
            media_url: mediaUrl,
            ...(safeMime ? { mime_type: safeMime } : {}),
            ...(typeof emb.title === 'string' && emb.title.trim() ? { title: emb.title.trim().slice(0, 120) } : {}),
            ...(typeof emb.site_name === 'string' && emb.site_name.trim() ? { site_name: emb.site_name.trim().slice(0, 80) } : {}),
          };
        }
        return {
          ...emb,
          ...(emb.thumbnail_url ? { thumbnail_url: normalizeAssetUrl(emb.thumbnail_url) || undefined } : {}),
          ...(emb.image ? { image: normalizeAssetUrl(emb.image) } : {}),
          ...(emb.avatar_url ? { avatar_url: normalizeAssetUrl(emb.avatar_url) } : {}),
          ...(emb.iframe_url ? { iframe_url: sanitizeIframeUrl(emb.iframe_url) } : {}),
        };
      })
      .filter(Boolean);
  }

  public static sanitizeImages(images?: any[]): MediaItem[] {
    return (images || [])
      .map((img: any) => ({ ...img, url: normalizeAssetUrl(img?.url) }))
      .filter((img: any) => Boolean(img.url))
      .map((img: any, idx: number): MediaItem => {
        const variants = sanitizeVariants(img.variants);
        return {
          url: img.url,
          source: img.source || 'other',
          index: typeof img.index === 'number' ? img.index : idx,
          ...(img.type === 'image' || img.type === 'gif_video' ? { type: img.type } : {}),
          ...(variants ? { variants } : {}),
          ...(isPositiveNum(img.width) ? { width: img.width } : {}),
          ...(isPositiveNum(img.height) ? { height: img.height } : {}),
          ...(isPositiveNum(img.aspectRatio) ? { aspectRatio: img.aspectRatio } : {}),
          ...(img.warning === 'spoiler' || img.warning === 'sensitive' ? { warning: img.warning } : {}),
          ...(img.is_gif === true || img.source === 'tenor' ? { is_gif: true } : {}),
        };
      });
  }
}
