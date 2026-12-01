import React, { useEffect, useRef, useState } from 'react';
import { VideoEmbed } from '@oomfy/shared';
import { AlertTriangle, ExternalLink, Film, Play, RotateCcw, X } from 'lucide-react';
import { EmbedCardShell } from './EmbedCardShell.js';
import { UrlHelper } from '../../utils/UrlHelper.js';
import { useCloseOnViewInactive, useViewActive } from '../../contexts/ViewActivityContext.js';

interface Props {
  embed: VideoEmbed;
  href: string;
  onOpen: (e: React.MouseEvent) => void;
  isHiddenSlide?: boolean;
}

const ALLOWED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
]);

function getHostLabel(urlStr: string, fallback?: string): string {
  if (fallback?.trim()) return fallback.trim();
  try {
    return new URL(urlStr).hostname.toLowerCase();
  } catch {
    return 'Video externo';
  }
}

export const VideoEmbedCard: React.FC<Props> = ({ embed, href, onOpen, isHiddenSlide = false }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasError, setHasError] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isViewActive = useViewActive();

  useCloseOnViewInactive(isPlaying, () => {
    videoRef.current?.pause();
    setIsPlaying(false);
  });

  useEffect(() => {
    if ((!isViewActive || isHiddenSlide) && isPlaying) {
      videoRef.current?.pause();
      setIsPlaying(false);
    }
  }, [isViewActive, isHiddenSlide, isPlaying]);

  const rawVideoUrl = embed.media_url || embed.url;
  const isSafe = UrlHelper.isSafeDirectVideoUrl(rawVideoUrl);

  if (!isSafe) {
    return (
      <EmbedCardShell
        href={href}
        onOpen={onOpen}
        badgeLabel={getHostLabel(embed.url, embed.site_name)}
        badgeClass="text-brand-400 border-brand-500/40 bg-brand-500/10"
        badgeIcon={<ExternalLink className="w-3 h-3 flex-shrink-0" aria-hidden="true" />}
        title={embed.title || embed.url}
        isHiddenSlide={isHiddenSlide}
      />
    );
  }

  const hostLabel = getHostLabel(rawVideoUrl, embed.site_name);
  const titleLabel = embed.title || 'Video directo';
  const safeMime =
    embed.mime_type && ALLOWED_VIDEO_MIME_TYPES.has(embed.mime_type.toLowerCase())
      ? embed.mime_type.toLowerCase()
      : undefined;

  return (
    <div
      data-no-card-nav="true"
      onClick={(e) => e.stopPropagation()}
      className="border border-dark-border bg-dark-card/60 overflow-hidden w-full flex flex-col font-mono"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-dark-border bg-dark-card/90">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase text-brand-400 min-w-0 truncate">
          <Film className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
          <span className="truncate">Video • {hostLabel}</span>
        </span>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {isPlaying && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                videoRef.current?.pause();
                setIsPlaying(false);
                setHasError(false);
              }}
              aria-label="Cerrar reproductor de video"
              className="px-2 py-0.5 text-[10px] font-bold border border-dark-border bg-dark-bg text-dark-text hover:text-white inline-flex items-center gap-1"
            >
              <X className="w-3 h-3" aria-hidden="true" />
              <span>Cerrar</span>
            </button>
          )}
          <a
            href={href}
            onClick={onOpen}
            title={`Abrir enlace externo (${hostLabel})`}
            aria-label={`Abrir enlace externo de ${titleLabel}`}
            className="p-1 text-dark-muted hover:text-brand-400 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      <div className="aspect-video w-full bg-black relative flex items-center justify-center overflow-hidden">
        {!isPlaying ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setHasError(false);
              setIsPlaying(true);
            }}
            aria-label={`Reproducir video ${titleLabel} desde ${hostLabel}`}
            className="w-full h-full flex flex-col items-center justify-center gap-2.5 p-4 text-center cursor-pointer group bg-black/85 hover:bg-black/75 transition-colors"
            data-on-dark="true"
          >
            <span className="p-3 border border-brand-500/80 bg-brand-500/20 text-white group-hover:bg-brand-500 group-hover:text-black transition-colors shadow-pixel">
              <Play className="w-5 h-5 fill-current" aria-hidden="true" />
            </span>
            <span className="text-xs font-bold text-white line-clamp-1 max-w-full px-2">
              {titleLabel}
            </span>
            <span className="text-[10px] text-dark-muted font-sans">
              Reproducir video externo ({hostLabel})
            </span>
          </button>
        ) : hasError ? (
          <div className="p-4 text-center flex flex-col items-center gap-2 text-xs text-dark-muted" data-on-dark="true">
            <AlertTriangle className="w-5 h-5 text-amber-400" aria-hidden="true" />
            <p className="text-white font-bold">No se pudo reproducir el video aquí.</p>
            <div className="flex items-center gap-2 mt-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setHasError(false);
                }}
                className="px-2.5 py-1 border border-dark-border bg-dark-card text-white hover:border-brand-500 inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Reintentar</span>
              </button>
              <a
                href={href}
                onClick={onOpen}
                className="px-2.5 py-1 border border-brand-500 text-brand-400 hover:bg-brand-500 hover:text-black font-bold inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                <span>Abrir enlace</span>
              </a>
            </div>
          </div>
        ) : (
          <video
            ref={videoRef}
            controls
            autoPlay
            playsInline
            preload="metadata"
            width={1280}
            height={720}
            {...({ loading: 'lazy' } as any)}
            onError={() => setHasError(true)}
            aria-label={titleLabel}
            className="w-full h-full object-contain bg-black"
          >
            <source src={rawVideoUrl} type={safeMime} />
            Tu navegador no soporta la reproducción de video HTML5.
          </video>
        )}
      </div>
    </div>
  );
};
