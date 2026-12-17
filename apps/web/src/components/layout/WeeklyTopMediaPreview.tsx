import React from 'react';
import { Publication } from '@oomfy/shared';
import { resolveMediaDisplay } from '../publication/mediaVariantHelpers.js';

interface Props {
  publication: Publication;
}

export const WeeklyTopMediaPreview: React.FC<Props> = ({ publication }) => {
  const firstImg = publication.images?.[0];
  if (firstImg) {
    const display = resolveMediaDisplay(firstImg);
    const imgSrc = display.isGifVideo ? display.posterUrl : display.feedUrl;
    const isWarned = firstImg.warning === 'spoiler' || firstImg.warning === 'sensitive';
    const mediaClass = `aspect-video w-full object-cover border border-dark-border block ${
      isWarned ? 'blur-md scale-105' : ''
    }`;

    if (imgSrc || (display.isGifVideo && display.mp4Url)) {
      return (
        <div className="relative overflow-hidden">
          {imgSrc ? (
            <img
              src={imgSrc}
              alt={isWarned ? 'Vista previa oculta por advertencia' : 'Multimedia de la publicación destacada'}
              loading="lazy"
              decoding="async"
              className={mediaClass}
            />
          ) : (
            <video
              src={display.mp4Url!}
              autoPlay
              loop
              muted
              playsInline
              aria-label="GIF adjunto"
              className={mediaClass}
            />
          )}
          {isWarned && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-[10px] font-bold uppercase tracking-wider text-white px-2 text-center">
              {firstImg.warning === 'spoiler' ? 'Spoiler' : 'Contenido sensible'}
            </span>
          )}
          {display.isGifVideo && (
            <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 text-[9px] font-bold uppercase bg-black/80 text-white border border-dark-border">
              GIF
            </span>
          )}
          {publication.images && publication.images.length > 1 && (
            <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 text-[9px] font-bold bg-black/80 text-white border border-dark-border">
              +{publication.images.length - 1}
            </span>
          )}
        </div>
      );
    }
  }

  if (!publication.content) {
    if (publication.poll) {
      return (
        <p className="px-2 py-1.5 text-[11px] border border-dark-border bg-dark-card/60 text-dark-muted truncate">
          Encuesta · {publication.poll.options.length} opciones
        </p>
      );
    }
    if (publication.target_publication) {
      return (
        <p className="px-2 py-1.5 text-[11px] border border-dark-border bg-dark-card/60 text-dark-muted truncate">
          Cita a @{publication.target_publication.author.username}
        </p>
      );
    }
    if (publication.embeds?.length) {
      const embedTitle = 'title' in publication.embeds[0] ? publication.embeds[0].title : undefined;
      return (
        <p className="px-2 py-1.5 text-[11px] border border-dark-border bg-dark-card/60 text-dark-muted truncate">
          {embedTitle || 'Enlace adjunto'}
        </p>
      );
    }
  }

  return null;
};
