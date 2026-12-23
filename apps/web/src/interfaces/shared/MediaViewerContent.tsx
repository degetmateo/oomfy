import React from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { ImageMemoryCache } from '../../utils/imageCache.js';
import { useMediaLoadState } from '../../hooks/useMediaLoadState.js';
import { MediaErrorFallback } from '../../components/common/MediaErrorFallback.js';
import { ViewerMediaItem } from './mediaViewerTypes.js';

interface MediaViewerContentProps {
  item: ViewerMediaItem;
  transformStyle: React.CSSProperties;
  stopClickPropagation?: boolean;
  onDoubleClick?: (e: React.MouseEvent) => void;
  className?: string;
}

export const MediaViewerContent: React.FC<MediaViewerContentProps> = ({
  item,
  transformStyle,
  stopClickPropagation = false,
  onDoubleClick,
  className = '',
}) => {
  const isVideo = Boolean(item.isGifVideo);
  const media = useMediaLoadState<HTMLImageElement | HTMLVideoElement>({ src: item.url, isVideo });
  const isObscured = Boolean(item.warning && !item.isRevealed);
  const warningLabel = item.warning === 'spoiler' ? 'Spoiler' : 'Contenido sensible';
  const isPosterCached = Boolean(isVideo && item.posterUrl && ImageMemoryCache.has(item.posterUrl));
  const showLoadingStage = media.isLoading && !isPosterCached;

  const mediaClassName = `object-contain pointer-events-auto touch-none select-none transition-opacity duration-150 motion-reduce:transition-none ${
    showLoadingStage ? 'opacity-0' : 'opacity-100'
  } ${
    isObscured ? 'blur-2xl scale-110 brightness-50 pointer-events-none' : ''
  } ${className}`.trim();

  const handleClick = (e: React.MouseEvent) => {
    if (stopClickPropagation) e.stopPropagation();
  };

  return (
    <div className="relative flex items-center justify-center max-w-full max-h-full">
      {showLoadingStage && !media.isError && (
        <div
          aria-busy="true"
          data-viewer-loading="true"
          className="oomfy-media-frame pointer-events-none absolute w-[min(76vw,420px)] h-[min(50vh,300px)] border border-dark-border flex flex-col items-center justify-center gap-2 text-xs font-mono text-dark-muted"
        >
          <Loader2 className="w-6 h-6 animate-spin motion-reduce:animate-none opacity-75" aria-hidden="true" />
          <span>Cargando...</span>
        </div>
      )}

      {media.isError ? (
        <MediaErrorFallback
          label={item.isGifVideo || item.isGif ? 'No se pudo cargar el GIF' : 'No se pudo cargar la imagen'}
          onRetry={media.retry}
          className="w-[min(80vw,360px)] min-h-[200px] border border-dark-border bg-dark-card"
        />
      ) : isVideo ? (
        <video
          key={`${item.url}-${media.retryCount}`}
          ref={media.ref as React.RefObject<HTMLVideoElement>}
          src={item.url}
          poster={item.posterUrl || undefined}
          autoPlay
          loop
          muted
          playsInline
          draggable={false}
          aria-label={item.alt || 'GIF animado ampliado'}
          onLoadedMetadata={media.handleLoad}
          onLoadedData={media.handleLoad}
          onCanPlay={media.handleLoad}
          onError={media.handleError}
          onClick={handleClick}
          onDoubleClick={onDoubleClick}
          onDragStart={(e) => e.preventDefault()}
          style={transformStyle}
          className={mediaClassName}
        />
      ) : (
        <img
          key={`${item.url}-${media.retryCount}`}
          ref={media.ref as React.RefObject<HTMLImageElement>}
          src={item.url}
          alt={item.alt || 'Vista ampliada'}
          draggable={false}
          loading="eager"
          decoding={media.isCached ? 'sync' : 'async'}
          onLoad={media.handleLoad}
          onError={media.handleError}
          onClick={handleClick}
          onDoubleClick={onDoubleClick}
          onDragStart={(e) => e.preventDefault()}
          style={transformStyle}
          className={mediaClassName}
        />
      )}

      {isObscured && !media.isError && (
        <div
          data-no-card-nav="true"
          data-on-dark="true"
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center gap-3 p-4 text-center font-mono z-10"
        >
          <EyeOff className="w-6 h-6 text-amber-400" aria-hidden="true" />
          <span className="text-xs font-bold text-amber-300 uppercase tracking-wide">
            {warningLabel}
          </span>
          {item.onReveal && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                item.onReveal?.();
              }}
              className="min-h-[44px] px-4 py-2 bg-dark-bg/95 border border-amber-400/70 text-white hover:border-brand-400 hover:text-brand-400 text-xs font-bold flex items-center gap-1.5 pixel-button cursor-pointer touch-manipulation"
            >
              <Eye className="w-4 h-4" aria-hidden="true" />
              <span>Mostrar</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
