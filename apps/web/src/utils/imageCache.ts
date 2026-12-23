export interface ImageCacheMarkOptions {
  width?: number;
  height?: number;
  referrerPolicy?: ReferrerPolicy;
  pin?: boolean;
}

export interface CachedImageDimensions {
  width: number;
  height: number;
}

const MAX_CACHE_ENTRIES = 600;
const MAX_PINNED_IMAGES = 240;

const loadedUrls = new Map<string, number>();
const dimensionsCache = new Map<string, CachedImageDimensions>();
const pinnedImages = new Map<string, HTMLImageElement>();

function canPinUrl(url: string): boolean {
  return !url.startsWith('blob:') && !url.startsWith('data:');
}

function touchLru<T>(map: Map<string, T>, key: string, value: T, maxEntries: number, onEvict?: (val: T) => void): void {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    const evicted = map.get(oldestKey);
    map.delete(oldestKey);
    if (evicted !== undefined && onEvict) onEvict(evicted);
  }
}

function releasePinnedImage(img: HTMLImageElement): void {
  try {
    img.onload = null;
    img.onerror = null;
    img.src = '';
  } catch {}
}

function pinImage(url: string, referrerPolicy?: ReferrerPolicy): void {
  if (!canPinUrl(url) || typeof Image === 'undefined') return;
  const existing = pinnedImages.get(url);
  if (existing) {
    pinnedImages.delete(url);
    pinnedImages.set(url, existing);
    return;
  }
  try {
    const img = new Image();
    img.decoding = 'sync';
    if (referrerPolicy) img.referrerPolicy = referrerPolicy;
    img.src = url;
    if (typeof img.decode === 'function') {
      void img.decode().catch(() => {});
    }
    touchLru(pinnedImages, url, img, MAX_PINNED_IMAGES, releasePinnedImage);
  } catch {}
}

export const ImageMemoryCache = {
  has(url?: string | null): boolean {
    if (!url) return false;
    const ts = loadedUrls.get(url);
    if (ts === undefined) return false;
    loadedUrls.delete(url);
    loadedUrls.set(url, ts);
    return true;
  },

  mark(url?: string | null, options?: ImageCacheMarkOptions): void {
    if (!url) return;
    touchLru(loadedUrls, url, Date.now(), MAX_CACHE_ENTRIES);
    if (options?.width && options.width > 0 && options?.height && options.height > 0) {
      touchLru(dimensionsCache, url, { width: options.width, height: options.height }, MAX_CACHE_ENTRIES);
    }
    if (options?.pin !== false) {
      pinImage(url, options?.referrerPolicy);
    }
  },

  getDimensions(url?: string | null): CachedImageDimensions | undefined {
    if (!url) return undefined;
    const dims = dimensionsCache.get(url);
    if (!dims) return undefined;
    dimensionsCache.delete(url);
    dimensionsCache.set(url, dims);
    return dims;
  },

  invalidate(url?: string | null): void {
    if (!url) return;
    loadedUrls.delete(url);
    dimensionsCache.delete(url);
    const pinned = pinnedImages.get(url);
    if (pinned) {
      releasePinnedImage(pinned);
      pinnedImages.delete(url);
    }
  },

  preload(url?: string | null, referrerPolicy?: ReferrerPolicy): void {
    if (!url || loadedUrls.has(url) || typeof Image === 'undefined') return;
    try {
      const img = new Image();
      if (referrerPolicy) img.referrerPolicy = referrerPolicy;
      img.onload = () => {
        this.mark(url, {
          width: img.naturalWidth,
          height: img.naturalHeight,
          referrerPolicy,
          pin: true,
        });
      };
      img.onerror = () => {};
      img.src = url;
    } catch {}
  },

  clear(): void {
    for (const img of pinnedImages.values()) releasePinnedImage(img);
    pinnedImages.clear();
    dimensionsCache.clear();
    loadedUrls.clear();
  },
};
