import { MediaItem } from '@oomfy/shared';
import { resolveMediaUrl } from '../../utils/mediaUrl.js';

export interface ResolvedMediaDisplay {
  feedUrl: string | null;
  largeUrl: string | null;
  srcSet?: string;
  isGifVideo: boolean;
  mp4Url: string | null;
  posterUrl: string | null;
  width?: number;
  height?: number;
  aspectRatio?: number;
}

export function resolveMediaDisplay(img: MediaItem): ResolvedMediaDisplay {
  const variants = img?.variants;
  const mp4Raw = img?.type === 'gif_video' ? variants?.mp4 || img?.url : null;
  const mp4Url = resolveMediaUrl(mp4Raw);
  const isGifVideo = img?.type === 'gif_video' && Boolean(mp4Url);
  const posterUrl = isGifVideo ? resolveMediaUrl(variants?.poster) : null;

  const feedUrl = isGifVideo
    ? posterUrl || mp4Url
    : resolveMediaUrl(variants?.feed || img?.url);
  const largeUrl = isGifVideo
    ? mp4Url
    : resolveMediaUrl(variants?.large || variants?.feed || img?.url) || feedUrl;
  const thumbUrl = isGifVideo ? null : resolveMediaUrl(variants?.thumb);

  let srcSet: string | undefined;
  if (!isGifVideo && variants) {
    const entries = new Map<string, number>();
    if (thumbUrl) entries.set(thumbUrl, 320);
    if (feedUrl) entries.set(feedUrl, 1080);
    if (largeUrl) entries.set(largeUrl, 2048);
    if (entries.size > 1) {
      srcSet = Array.from(entries.entries())
        .map(([url, w]) => `${url} ${w}w`)
        .join(', ');
    }
  }

  const width = typeof img?.width === 'number' && img.width > 0 ? img.width : undefined;
  const height = typeof img?.height === 'number' && img.height > 0 ? img.height : undefined;
  const aspectRatio =
    typeof img?.aspectRatio === 'number' && img.aspectRatio > 0
      ? img.aspectRatio
      : width && height
        ? Number((width / height).toFixed(4))
        : undefined;

  return { feedUrl, largeUrl, srcSet, isGifVideo, mp4Url, posterUrl, width, height, aspectRatio };
}
