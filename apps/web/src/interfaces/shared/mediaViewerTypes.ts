import { MediaWarning } from '@oomfy/shared';
import { resolveMediaUrl } from '../../utils/mediaUrl.js';

export interface ViewerMediaItem {
  id: string;
  url: string;
  isGifVideo?: boolean;
  posterUrl?: string | null;
  isGif?: boolean;
  alt?: string;
  warning?: MediaWarning | null;
  isRevealed?: boolean;
  onReveal?: () => void;
}

export interface ImageViewerModalProps {
  items?: ViewerMediaItem[];
  initialIndex?: number;
  imageUrl?: string | null;
  onClose: () => void;
}

export interface NormalizedViewerMedia {
  items: ViewerMediaItem[];
  initialIndex: number;
}

export function clampViewerIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return Math.min(length - 1, Math.max(0, Math.trunc(index)));
}

export function normalizeViewerItems(
  props: Pick<ImageViewerModalProps, 'items' | 'imageUrl' | 'initialIndex'>
): NormalizedViewerMedia {
  const { items, imageUrl, initialIndex = 0 } = props;

  if (items && items.length > 0) {
    const resolved: ViewerMediaItem[] = [];
    let mappedIndex = 0;

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const safeUrl = resolveMediaUrl(item?.url);
      if (!safeUrl) continue;
      if (i === initialIndex) mappedIndex = resolved.length;
      resolved.push({
        ...item,
        url: safeUrl,
        posterUrl: item.posterUrl ? resolveMediaUrl(item.posterUrl) : null,
      });
    }

    return {
      items: resolved,
      initialIndex: clampViewerIndex(mappedIndex, resolved.length),
    };
  }

  const safeSingleUrl = resolveMediaUrl(imageUrl);
  if (safeSingleUrl) {
    return {
      items: [{ id: 'single-media', url: safeSingleUrl, alt: 'Vista ampliada' }],
      initialIndex: 0,
    };
  }

  return { items: [], initialIndex: 0 };
}
