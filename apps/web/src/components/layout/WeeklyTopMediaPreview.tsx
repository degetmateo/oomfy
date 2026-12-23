import React from 'react';
import { Publication } from '@oomfy/shared';
import { useMediaLoadState } from '../../hooks/useMediaLoadState.js';
import { CachedMediaImage } from '../common/CachedMediaImage.js';
import { MediaErrorFallback } from '../common/MediaErrorFallback.js';
import { resolveMediaDisplay } from '../publication/mediaVariantHelpers.js';

interface Props {
  publication: Publication;
}

const WeeklyTopVideoTile: React.FC<{ src: string; isWarned: boolean; className: string; children?: React.ReactNode }> = ({
  src,
  isWarned,
  className,
  children,
}) => {
  const media = useMediaLoadState<HTMLVideoElement>({ src, isVideo: true });

  return (
    <div
      aria-busy={media.isLoading ? 'true' : undefined}
      className="oomfy-media-frame relative aspect-video w-full overflow-hidden border border-dark-border"
    >
      {media.isError ? (
        <MediaErrorFallback variant="compact" label="Error" className="w-full h-full" />
      ) : (
        <video
          key={`${src}-${media.retryCount}`}
          ref={media.ref}
          src={src}
          autoPlay
          loop
          muted
          playsInline
          onLoadedMetadata={media.handleLoad}
          onLoadedData={media.handleLoad}
          onCanPlay={media.handleLoad}
          onError={media.handleError}
          aria-label="GIF adjunto"
          className={`${className} transition-opacity duration-150 motion-reduce:transition-none ${
            media.isLoading ? 'opacity-0' : 'opacity-100'
          } ${isWarned ? 'blur-md scale-105' : ''}`}
        />
      )}
      {children}
    </div>
  );
};

export const WeeklyTopMediaPreview: React.FC<Props> = ({ publication }) => {
  const firstImg = publication.images?.[0];
  if (firstImg) {
    const display = resolveMediaDisplay(firstImg);
    const imgSrc = display.isGifVideo ? display.posterUrl : display.feedUrl;
    const isWarned = firstImg.warning === 'spoiler' || firstImg.warning === 'sensitive';

    const overlays = (
      <>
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
      </>
    );

    if (imgSrc) {
      return (
        <CachedMediaImage
          src={imgSrc}
          alt={isWarned ? 'Vista previa oculta por advertencia' : 'Multimedia de la publicación destacada'}
          errorVariant="compact"
          errorLabel="Error"
          allowRetry={false}
          showLoadingIcon
          wrapperClassName="relative aspect-video w-full overflow-hidden border border-dark-border"
          className={`w-full h-full object-cover block ${isWarned ? 'blur-md scale-105' : ''}`}
        >
          {overlays}
        </CachedMediaImage>
      );
    }

    if (display.isGifVideo && display.mp4Url) {
      return (
        <WeeklyTopVideoTile src={display.mp4Url} isWarned={isWarned} className="w-full h-full object-cover block">
          {overlays}
        </WeeklyTopVideoTile>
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
