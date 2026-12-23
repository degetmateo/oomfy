import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { CachedImageDimensions, ImageMemoryCache } from '../utils/imageCache.js';

export type MediaLoadStatus = 'idle' | 'loading' | 'loaded' | 'error';

export interface UseMediaLoadStateOptions {
  src?: string | null;
  isVideo?: boolean;
  referrerPolicy?: ReferrerPolicy;
}

function getInitialStatus(src?: string | null): MediaLoadStatus {
  if (!src) return 'idle';
  return ImageMemoryCache.has(src) ? 'loaded' : 'loading';
}

export function useMediaLoadState<T extends HTMLElement = HTMLImageElement>({
  src,
  isVideo = false,
  referrerPolicy,
}: UseMediaLoadStateOptions) {
  const ref = useRef<T | null>(null);
  const [prevSrc, setPrevSrc] = useState(src);
  const [status, setStatus] = useState<MediaLoadStatus>(() => getInitialStatus(src));
  const [retryCount, setRetryCount] = useState(0);

  let effectiveStatus = status;
  if (src !== prevSrc) {
    setPrevSrc(src);
    setRetryCount(0);
    effectiveStatus = getInitialStatus(src);
    setStatus(effectiveStatus);
  }

  const isCached = Boolean(src && ImageMemoryCache.has(src));
  const cachedDims: CachedImageDimensions | undefined = src ? ImageMemoryCache.getDimensions(src) : undefined;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !src) return;
    if (!isVideo && el instanceof HTMLImageElement) {
      if (el.complete && el.naturalWidth > 0) {
        ImageMemoryCache.mark(src, {
          width: el.naturalWidth,
          height: el.naturalHeight,
          referrerPolicy,
          pin: true,
        });
        if (el.currentSrc && el.currentSrc !== src) {
          ImageMemoryCache.mark(el.currentSrc, {
            width: el.naturalWidth,
            height: el.naturalHeight,
            referrerPolicy,
            pin: true,
          });
        }
        setStatus('loaded');
      }
    } else if (isVideo && el instanceof HTMLVideoElement) {
      if (el.readyState >= 2) {
        ImageMemoryCache.mark(src, {
          width: el.videoWidth || undefined,
          height: el.videoHeight || undefined,
          pin: false,
        });
        setStatus('loaded');
      }
    }
  }, [src, isVideo, referrerPolicy, retryCount]);

  const handleLoad = useCallback(
    (e?: React.SyntheticEvent<HTMLImageElement | HTMLVideoElement>) => {
      if (src) {
        const target = e?.currentTarget;
        if (target && 'naturalWidth' in target) {
          ImageMemoryCache.mark(src, {
            width: target.naturalWidth || undefined,
            height: target.naturalHeight || undefined,
            referrerPolicy,
            pin: !isVideo,
          });
          if (target.currentSrc && target.currentSrc !== src) {
            ImageMemoryCache.mark(target.currentSrc, {
              width: target.naturalWidth || undefined,
              height: target.naturalHeight || undefined,
              referrerPolicy,
              pin: !isVideo,
            });
          }
        } else if (target && 'videoWidth' in target) {
          ImageMemoryCache.mark(src, {
            width: target.videoWidth || undefined,
            height: target.videoHeight || undefined,
            pin: false,
          });
        } else {
          ImageMemoryCache.mark(src, { referrerPolicy, pin: !isVideo });
        }
      }
      setStatus('loaded');
    },
    [src, isVideo, referrerPolicy]
  );

  const handleError = useCallback(() => {
    setStatus('error');
  }, []);

  const retry = useCallback(
    (e?: React.MouseEvent) => {
      e?.preventDefault();
      e?.stopPropagation();
      if (!src) return;
      ImageMemoryCache.invalidate(src);
      setRetryCount((c) => c + 1);
      setStatus('loading');
    },
    [src]
  );

  const getImgLoadingProps = useCallback(
    (priority = false) => ({
      loading: (priority || isCached ? 'eager' : 'lazy') as 'eager' | 'lazy',
      decoding: (isCached ? 'sync' : 'async') as 'sync' | 'async',
      ...(priority ? { fetchpriority: 'high' as const } : {}),
    }),
    [isCached]
  );

  return {
    ref,
    status: effectiveStatus,
    isLoading: Boolean(src) && effectiveStatus === 'loading',
    isLoaded: Boolean(src) && effectiveStatus === 'loaded',
    isError: Boolean(src) && effectiveStatus === 'error',
    isCached,
    cachedDims,
    retryCount,
    handleLoad,
    handleError,
    retry,
    getImgLoadingProps,
  };
}
