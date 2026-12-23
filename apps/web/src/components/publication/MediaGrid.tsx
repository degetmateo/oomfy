import React, { useMemo, useState } from 'react';
import { MediaItem } from '@oomfy/shared';
import { ImageViewerModal, ViewerMediaItem } from '../common/ImageViewerModal.js';
import { resolveMediaUrl } from '../../utils/mediaUrl.js';
import { ImageMemoryCache } from '../../utils/imageCache.js';
import { isGifMedia, MediaTileContent, ResolvedMediaItem } from './MediaTileContent.js';
import { resolveMediaDisplay } from './mediaVariantHelpers.js';
import { computeSingleMediaSizing } from './singleMediaSizing.js';

interface MediaGridProps {
  images: MediaItem[];
  priority?: boolean;
  compact?: boolean;
}

export const MediaGrid: React.FC<MediaGridProps> = ({ images, priority = false, compact = false }) => {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  const [measuredDims, setMeasuredDims] = useState<Record<string, { width: number; height: number }>>({});

  const validImages: ResolvedMediaItem[] = (images || [])
    .flatMap((img): ResolvedMediaItem[] => {
      const feedUrl = resolveMediaUrl(img?.variants?.feed || img?.url);
      if (!feedUrl || failedUrls[feedUrl]) return [];
      const largeUrl = resolveMediaUrl(img?.variants?.large || img?.variants?.feed || img?.url);
      return [{ ...img, resolvedUrl: feedUrl, zoomUrl: largeUrl || feedUrl }];
    })
    .slice(0, 4);

  const viewerItems = useMemo<ViewerMediaItem[]>(
    () =>
      validImages.map((img, i) => {
        const display = resolveMediaDisplay(img);
        const isGif = isGifMedia(img);
        return {
          id: `${img.resolvedUrl}-${img.index ?? i}`,
          url: display.isGifVideo
            ? display.mp4Url || img.resolvedUrl
            : display.largeUrl || img.zoomUrl || img.resolvedUrl,
          isGifVideo: display.isGifVideo,
          posterUrl: display.posterUrl,
          isGif,
          alt: isGif ? 'GIF animado ampliado' : 'Vista ampliada',
          warning: img.warning ?? null,
          isRevealed: Boolean(revealed[i]),
          onReveal: () => setRevealed((prev) => ({ ...prev, [i]: true })),
        };
      }),
    [validImages, revealed]
  );

  if (validImages.length === 0) return null;
  const count = validImages.length;

  const openZoom = (e: React.MouseEvent, idx: number) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedIndex(idx);
  };

  const handleImageError = (url: string) => {
    setFailedUrls((prev) => ({ ...prev, [url]: true }));
  };

  const handleDimensionsDetected = (url: string, width: number, height: number) => {
    setMeasuredDims((prev) => {
      if (prev[url]?.width === width && prev[url]?.height === height) return prev;
      return { ...prev, [url]: { width, height } };
    });
  };

  const getImgLoadingProps = (url: string, idx: number) => {
    const isLcp = priority && idx === 0;
    const isCached = ImageMemoryCache.has(url);
    return {
      loading: (isLcp || isCached ? 'eager' : 'lazy') as 'eager' | 'lazy',
      decoding: (isCached ? 'sync' : 'auto') as 'sync' | 'auto',
      ...(isLcp ? { fetchpriority: 'high' as const } : {}),
    };
  };

  const singleImg = validImages[0];
  const singleDisplay = count === 1 ? resolveMediaDisplay(singleImg) : null;
  const singleMeasured = count === 1 ? measuredDims[singleImg.resolvedUrl] : undefined;
  const singleSizing = singleDisplay
    ? computeSingleMediaSizing(
        {
          width: singleDisplay.width ?? singleMeasured?.width,
          height: singleDisplay.height ?? singleMeasured?.height,
          aspectRatio: singleDisplay.aspectRatio,
        },
        compact
      )
    : null;
  const expandSingle = Boolean(singleSizing?.shouldExpand && singleSizing.targetWidthPx);
  const isSingleObscured = Boolean(count === 1 && singleImg.warning && !revealed[0]);

  const gridRowsClass = count >= 3 ? 'grid-rows-2' : '';
  const gridHeightClass = count >= 3
    ? (compact ? 'aspect-[16/9] max-h-[240px]' : 'aspect-[16/9] max-h-[380px]')
    : (compact ? 'aspect-[16/9] max-h-[220px]' : 'aspect-[16/9] max-h-[360px]');

  return (
    <>
      {count === 1 ? (
        <div
          data-no-card-nav="true"
          data-single-media-expanded={expandSingle ? 'true' : undefined}
          style={expandSingle ? { width: `min(100%, ${singleSizing?.targetWidthPx}px)` } : undefined}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`${expandSingle ? 'max-w-full' : 'w-fit max-w-full'} overflow-hidden bg-dark-card border border-dark-border transition-colors ${
            isSingleObscured ? 'min-w-[240px] min-h-[160px]' : 'hover:border-brand-500/60'
          }`}
        >
          <MediaTileContent
            img={singleImg}
            sizes="(max-width: 640px) 100vw, 600px"
            imgClassName={`block max-w-full ${expandSingle ? 'w-full' : 'w-auto'} h-auto object-contain ${compact ? 'max-h-[280px]' : 'max-h-[560px] sm:max-h-[600px]'}`}
            wrapperClassName={`relative overflow-hidden ${expandSingle ? 'w-full' : ''} ${isSingleObscured ? 'min-w-[240px] min-h-[160px]' : ''}`}
            loadingProps={getImgLoadingProps(singleImg.resolvedUrl, 0)}
            isRevealed={Boolean(revealed[0])}
            onReveal={() => setRevealed((prev) => ({ ...prev, 0: true }))}
            onHide={() => setRevealed((prev) => ({ ...prev, 0: false }))}
            onOpenZoom={(e) => openZoom(e, 0)}
            onError={handleImageError}
            onDimensionsDetected={
              !singleDisplay?.width || !singleDisplay?.height
                ? (w, h) => handleDimensionsDetected(singleImg.resolvedUrl, w, h)
                : undefined
            }
          />
        </div>
      ) : (
        <div
          data-no-card-nav="true"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`grid grid-cols-2 ${gridRowsClass} gap-0.5 w-full ${gridHeightClass} border border-dark-border bg-dark-bg overflow-hidden`}
        >
          {validImages.map((img, i) => (
            <div
              key={img.resolvedUrl + i}
              className={`relative min-h-0 h-full overflow-hidden bg-dark-card group ${count === 3 && i === 0 ? 'row-span-2' : ''}`}
            >
              <MediaTileContent
                img={img}
                sizes="(max-width: 640px) 50vw, 300px"
                imgClassName="block w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                wrapperClassName="relative w-full h-full overflow-hidden"
                loadingProps={getImgLoadingProps(img.resolvedUrl, i)}
                isRevealed={Boolean(revealed[i])}
                onReveal={() => setRevealed((prev) => ({ ...prev, [i]: true }))}
                onHide={() => setRevealed((prev) => ({ ...prev, [i]: false }))}
                onOpenZoom={(e) => openZoom(e, i)}
                onError={handleImageError}
              />
            </div>
          ))}
        </div>
      )}

      {selectedIndex !== null && (
        <ImageViewerModal
          items={viewerItems}
          initialIndex={selectedIndex}
          onClose={() => setSelectedIndex(null)}
        />
      )}
    </>
  );
};
