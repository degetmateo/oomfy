import React, { useRef, useState } from 'react';
import { Eye, EyeOff, Film, Image as ImageIcon, Pause, Play } from 'lucide-react';
import { MediaItem } from '@oomfy/shared';
import { ImageMemoryCache } from '../../utils/imageCache.js';
import { useMediaLoadState } from '../../hooks/useMediaLoadState.js';
import { MediaErrorFallback } from '../common/MediaErrorFallback.js';
import { resolveMediaDisplay } from './mediaVariantHelpers.js';

export type ResolvedMediaItem = MediaItem & { resolvedUrl: string; zoomUrl?: string };

export function isGifMedia(img: ResolvedMediaItem): boolean {
  return Boolean(img.type === 'gif_video' || img.is_gif || img.source === 'tenor' || /\.gif(?:$|[?#])/i.test(img.resolvedUrl));
}

interface MediaTileContentProps {
  img: ResolvedMediaItem;
  imgClassName: string;
  wrapperClassName?: string;
  isSingle?: boolean;
  compact?: boolean;
  sizes?: string;
  loadingProps: { loading: 'eager' | 'lazy'; decoding: 'sync' | 'auto'; fetchpriority?: 'high' };
  isRevealed: boolean;
  onReveal: () => void;
  onHide: () => void;
  onOpenZoom: (e: React.MouseEvent, url: string) => void;
  onDimensionsDetected?: (width: number, height: number) => void;
}

export const MediaTileContent: React.FC<MediaTileContentProps> = ({
  img, imgClassName, wrapperClassName = 'relative', isSingle = false, compact = false, sizes,
  loadingProps, isRevealed, onReveal, onHide, onOpenZoom, onDimensionsDetected,
}) => {
  const display = resolveMediaDisplay(img);
  const isGif = isGifMedia(img);
  const isVideo = Boolean(display.isGifVideo && display.mp4Url);
  const activeSrc = isVideo ? display.mp4Url : (display.feedUrl || img.resolvedUrl);
  const media = useMediaLoadState<HTMLImageElement | HTMLVideoElement>({ src: activeSrc, isVideo });
  const [isPaused, setIsPaused] = useState(false);
  const [hasFrozenFrame, setHasFrozenFrame] = useState(false);
  const [resumeKey, setResumeKey] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const hasWarning = Boolean(img.warning);
  const isObscured = hasWarning && !isRevealed;
  const warningText = img.warning === 'spoiler' ? 'Spoiler' : 'Contenido sensible';
  const zoomTarget = display.largeUrl || img.zoomUrl || img.resolvedUrl;

  const cachedDims = media.cachedDims || ImageMemoryCache.getDimensions(img.resolvedUrl);
  const resolvedWidth = display.width ?? cachedDims?.width;
  const resolvedHeight = display.height ?? cachedDims?.height;
  const resolvedAspect =
    display.aspectRatio ??
    (resolvedWidth && resolvedHeight ? Number((resolvedWidth / resolvedHeight).toFixed(4)) : undefined);

  const mediaStyle: React.CSSProperties = {
    imageRendering: 'auto',
    ...(resolvedAspect && !isObscured ? { aspectRatio: String(resolvedAspect) } : {}),
  };

  const isPosterCached = Boolean(display.posterUrl && ImageMemoryCache.has(display.posterUrl));
  const showLoadingFrame = media.isLoading && !isPaused && !(isVideo && isPosterCached);
  const wrapperLoadingClass =
    isSingle && showLoadingFrame
      ? resolvedAspect
        ? 'min-w-[260px] sm:min-w-[320px]'
        : compact
          ? 'min-w-[220px] min-h-[160px]'
          : 'min-w-[260px] sm:min-w-[320px] min-h-[200px]'
      : '';
  const wrapperStyle: React.CSSProperties | undefined =
    isSingle && showLoadingFrame && resolvedAspect && !isObscured
      ? { aspectRatio: String(resolvedAspect) }
      : undefined;

  const handleTogglePause = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const videoEl = media.ref.current instanceof HTMLVideoElement ? media.ref.current : null;
    if (isVideo && videoEl) {
      if (isPaused) { void videoEl.play?.().catch(() => {}); setIsPaused(false); }
      else { videoEl.pause?.(); setIsPaused(true); }
      return;
    }
    if (!isPaused) {
      let captured = false;
      const imgEl = media.ref.current instanceof HTMLImageElement ? media.ref.current : null;
      const canvas = canvasRef.current;
      if (imgEl && canvas) {
        try {
          const w = imgEl.naturalWidth || imgEl.width || 0, h = imgEl.naturalHeight || imgEl.height || 0;
          if (w > 0 && h > 0) {
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (ctx) { ctx.drawImage(imgEl, 0, 0, w, h); captured = true; }
          }
        } catch { captured = false; }
      }
      setHasFrozenFrame(captured); setIsPaused(true);
      return;
    }
    setHasFrozenFrame(false); setIsPaused(false); setResumeKey((prev) => prev + 1);
  };

  const blurClass = isObscured ? 'blur-2xl scale-110 brightness-50 pointer-events-none select-none' : '';
  const hideUntilLoaded = showLoadingFrame ? 'opacity-0' : 'opacity-100';

  return (
    <div
      aria-busy={showLoadingFrame ? 'true' : undefined}
      style={wrapperStyle}
      onClick={(e) => {
        if (isObscured || media.isError) { e.preventDefault(); e.stopPropagation(); return; }
        onOpenZoom(e, zoomTarget);
      }}
      className={`oomfy-media-frame ${wrapperClassName} ${wrapperLoadingClass} ${isObscured || media.isError ? 'cursor-default' : 'cursor-pointer'}`}
    >
      {media.isError ? (
        <MediaErrorFallback
          label={isGif ? 'No se pudo cargar el GIF' : 'No se pudo cargar la imagen'}
          variant={compact ? 'compact' : 'default'}
          onRetry={media.retry}
          className={isSingle ? 'min-w-[240px] min-h-[160px] w-full' : 'w-full h-full'}
        />
      ) : isVideo && display.mp4Url ? (
        <video
          key={`${display.mp4Url}-${media.retryCount}`}
          ref={media.ref as React.RefObject<HTMLVideoElement>}
          src={display.mp4Url}
          poster={display.posterUrl || undefined}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          width={resolvedWidth}
          height={resolvedHeight}
          aria-label="GIF animado"
          onLoadedMetadata={(e) => {
            const { videoWidth, videoHeight } = e.currentTarget;
            if (videoWidth > 0 && videoHeight > 0) onDimensionsDetected?.(videoWidth, videoHeight);
            media.handleLoad(e);
          }}
          onLoadedData={media.handleLoad}
          onCanPlay={media.handleLoad}
          onError={media.handleError}
          style={mediaStyle}
          className={`${imgClassName} transition-opacity duration-150 motion-reduce:transition-none ${hideUntilLoaded} ${blurClass}`}
        />
      ) : (
        <>
          {isGif && <canvas ref={canvasRef} aria-label="Fotograma pausado de GIF" className={isPaused && hasFrozenFrame ? imgClassName : 'hidden'} />}
          {isGif && isPaused ? (
            !hasFrozenFrame ? (
              <div role="img" aria-label="GIF en pausa" className="w-full min-h-[140px] h-full bg-dark-card flex items-center justify-center p-4 text-xs font-mono text-dark-muted">
                GIF pausado
              </div>
            ) : null
          ) : (
            <img
              key={`${img.resolvedUrl}-${resumeKey}-${media.retryCount}`}
              ref={media.ref as React.RefObject<HTMLImageElement>}
              src={display.feedUrl || img.resolvedUrl}
              srcSet={display.srcSet}
              sizes={display.srcSet ? sizes : undefined}
              width={resolvedWidth}
              height={resolvedHeight}
              alt="Adjunto de publicación"
              onLoad={(e) => {
                media.handleLoad(e);
                const { naturalWidth, naturalHeight } = e.currentTarget;
                if (naturalWidth > 0 && naturalHeight > 0) onDimensionsDetected?.(naturalWidth, naturalHeight);
              }}
              onError={media.handleError}
              style={mediaStyle}
              className={`${imgClassName} transition-opacity duration-150 motion-reduce:transition-none ${hideUntilLoaded} ${blurClass}`}
              {...loadingProps}
            />
          )}
        </>
      )}

      {showLoadingFrame && !isObscured && !media.isError && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center text-dark-muted/45">
          {isGif ? <Film className="w-6 h-6" /> : <ImageIcon className="w-6 h-6" />}
        </span>
      )}

      {isObscured && !media.isError && (
        <div data-no-card-nav="true" data-on-dark="true" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }} className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center gap-2 p-3 text-center font-mono">
          <EyeOff className="w-5 h-5 text-amber-400" aria-hidden="true" />
          <span className="text-xs font-bold text-amber-300 uppercase tracking-wide">{warningText}</span>
          <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onReveal(); }} className="px-3 py-1 bg-dark-bg/95 border border-amber-400/70 text-white hover:border-brand-400 hover:text-brand-400 text-xs font-bold flex items-center gap-1.5 pixel-button cursor-pointer">
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Mostrar</span>
          </button>
        </div>
      )}

      {hasWarning && isRevealed && !media.isError && (
        <button type="button" data-no-card-nav="true" data-on-dark="true" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onHide(); }} aria-label="Ocultar imagen censurada" className="absolute top-1.5 left-1.5 z-10 px-2 py-0.5 bg-black/85 border border-dark-border text-[10px] font-mono text-amber-300 hover:text-white flex items-center gap-1 cursor-pointer">
          <EyeOff className="w-3 h-3" aria-hidden="true" />
          <span>Ocultar</span>
        </button>
      )}

      {isGif && !isObscured && !media.isError && (
        <button type="button" data-no-card-nav="true" aria-pressed={isPaused} aria-label={isPaused ? 'Reanudar GIF' : 'Pausar GIF'} title={isPaused ? 'Reanudar GIF' : 'Pausar GIF'} onClick={handleTogglePause} className="absolute bottom-2 left-2 z-10 w-7 h-7 flex items-center justify-center bg-black/75 hover:bg-black/90 text-white hover:text-brand-400 border border-white/20 transition-colors cursor-pointer">
          {isPaused ? <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" /> : <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />}
        </button>
      )}
    </div>
  );
};
