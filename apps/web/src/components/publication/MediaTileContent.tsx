import React, { useRef, useState } from 'react';
import { Eye, EyeOff, Pause, Play } from 'lucide-react';
import { MediaItem } from '@oomfy/shared';
import { ImageMemoryCache } from '../../utils/imageCache.js';
import { resolveMediaDisplay } from './mediaVariantHelpers.js';

export type ResolvedMediaItem = MediaItem & { resolvedUrl: string; zoomUrl?: string };

export function isGifMedia(img: ResolvedMediaItem): boolean {
  return Boolean(img.type === 'gif_video' || img.is_gif || img.source === 'tenor' || /\.gif(?:$|[?#])/i.test(img.resolvedUrl));
}

interface MediaTileContentProps {
  img: ResolvedMediaItem;
  imgClassName: string;
  wrapperClassName?: string;
  sizes?: string;
  loadingProps: { loading: 'eager' | 'lazy'; decoding: 'sync' | 'auto'; fetchpriority?: 'high' };
  isRevealed: boolean;
  onReveal: () => void;
  onHide: () => void;
  onOpenZoom: (e: React.MouseEvent, url: string) => void;
  onError: (url: string) => void;
  onDimensionsDetected?: (width: number, height: number) => void;
}

export const MediaTileContent: React.FC<MediaTileContentProps> = ({
  img, imgClassName, wrapperClassName = 'relative', sizes, loadingProps, isRevealed,
  onReveal, onHide, onOpenZoom, onError, onDimensionsDetected,
}) => {
  const display = resolveMediaDisplay(img);
  const isGif = isGifMedia(img);
  const [isPaused, setIsPaused] = useState(false);
  const [hasFrozenFrame, setHasFrozenFrame] = useState(false);
  const [resumeKey, setResumeKey] = useState(0);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const hasWarning = Boolean(img.warning);
  const isObscured = hasWarning && !isRevealed;
  const warningText = img.warning === 'spoiler' ? 'Spoiler' : 'Contenido sensible';
  const zoomTarget = display.largeUrl || img.zoomUrl || img.resolvedUrl;
  const mediaStyle: React.CSSProperties = {
    imageRendering: 'auto',
    ...(display.aspectRatio && !isObscured ? { aspectRatio: String(display.aspectRatio) } : {}),
  };

  const handleTogglePause = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (display.isGifVideo && videoRef.current) {
      if (isPaused) { void videoRef.current.play?.().catch(() => {}); setIsPaused(false); }
      else { videoRef.current.pause?.(); setIsPaused(true); }
      return;
    }
    if (!isPaused) {
      let captured = false;
      const imgEl = imgRef.current, canvas = canvasRef.current;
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

  return (
    <div
      onClick={(e) => {
        if (isObscured) { e.preventDefault(); e.stopPropagation(); return; }
        onOpenZoom(e, zoomTarget);
      }}
      className={`${wrapperClassName} ${isObscured ? 'cursor-default' : 'cursor-pointer'}`}
    >
      {display.isGifVideo && display.mp4Url ? (
        <video
          ref={videoRef}
          src={display.mp4Url}
          poster={display.posterUrl || undefined}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          width={display.width}
          height={display.height}
          aria-label="GIF animado"
          onLoadedMetadata={(e) => {
            const { videoWidth, videoHeight } = e.currentTarget;
            if (videoWidth > 0 && videoHeight > 0) onDimensionsDetected?.(videoWidth, videoHeight);
          }}
          onError={() => onError(img.resolvedUrl)}
          style={mediaStyle}
          className={`${imgClassName} ${isObscured ? 'blur-2xl scale-110 brightness-50 pointer-events-none select-none' : ''}`}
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
              key={`${img.resolvedUrl}-${resumeKey}`}
              ref={imgRef}
              src={display.feedUrl || img.resolvedUrl}
              srcSet={display.srcSet}
              sizes={display.srcSet ? sizes : undefined}
              width={display.width}
              height={display.height}
              alt="Adjunto de publicación"
              onLoad={(e) => {
                ImageMemoryCache.mark(display.feedUrl || img.resolvedUrl);
                const { naturalWidth, naturalHeight } = e.currentTarget;
                if (naturalWidth > 0 && naturalHeight > 0) onDimensionsDetected?.(naturalWidth, naturalHeight);
              }}
              onError={() => onError(img.resolvedUrl)}
              style={mediaStyle}
              className={`${imgClassName} ${isObscured ? 'blur-2xl scale-110 brightness-50 pointer-events-none select-none' : ''}`}
              {...loadingProps}
            />
          )}
        </>
      )}

      {isObscured && (
        <div data-no-card-nav="true" data-on-dark="true" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }} className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center gap-2 p-3 text-center font-mono">
          <EyeOff className="w-5 h-5 text-amber-400" aria-hidden="true" />
          <span className="text-xs font-bold text-amber-300 uppercase tracking-wide">{warningText}</span>
          <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onReveal(); }} className="px-3 py-1 bg-dark-bg/95 border border-amber-400/70 text-white hover:border-brand-400 hover:text-brand-400 text-xs font-bold flex items-center gap-1.5 pixel-button cursor-pointer">
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Mostrar</span>
          </button>
        </div>
      )}

      {hasWarning && isRevealed && (
        <button type="button" data-no-card-nav="true" data-on-dark="true" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onHide(); }} aria-label="Ocultar imagen censurada" className="absolute top-1.5 left-1.5 z-10 px-2 py-0.5 bg-black/85 border border-dark-border text-[10px] font-mono text-amber-300 hover:text-white flex items-center gap-1 cursor-pointer">
          <EyeOff className="w-3 h-3" aria-hidden="true" />
          <span>Ocultar</span>
        </button>
      )}

      {isGif && !isObscured && (
        <button type="button" data-no-card-nav="true" aria-pressed={isPaused} aria-label={isPaused ? 'Reanudar GIF' : 'Pausar GIF'} title={isPaused ? 'Reanudar GIF' : 'Pausar GIF'} onClick={handleTogglePause} className="absolute bottom-2 left-2 z-10 w-7 h-7 flex items-center justify-center bg-black/75 hover:bg-black/90 text-white hover:text-brand-400 border border-white/20 transition-colors cursor-pointer">
          {isPaused ? <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" /> : <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />}
        </button>
      )}
    </div>
  );
};
