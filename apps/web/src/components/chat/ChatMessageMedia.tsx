import React from 'react';
import { Film, Image as ImageIcon } from 'lucide-react';
import { resolveMediaUrl } from '../../utils/mediaUrl.js';
import { useMediaLoadState } from '../../hooks/useMediaLoadState.js';
import { MediaErrorFallback } from '../common/MediaErrorFallback.js';

interface Props {
  mediaUrls?: string[];
  gifUrl?: string | null;
  onImageClick?: (url: string) => void;
}

interface ChatMediaTileProps {
  url: string;
  alt: string;
  isGif?: boolean;
  isSingle: boolean;
  onImageClick?: (url: string) => void;
}

const ChatMediaTile: React.FC<ChatMediaTileProps> = ({ url, alt, isGif = false, isSingle, onImageClick }) => {
  const media = useMediaLoadState<HTMLImageElement>({ src: url });
  const loadingProps = media.getImgLoadingProps(false);
  const sizeClass = isSingle ? 'max-h-96 sm:max-h-[420px]' : 'max-h-80 sm:max-h-96';

  if (media.isError) {
    return (
      <MediaErrorFallback
        label={isGif ? 'No se pudo cargar el GIF' : 'No se pudo cargar la imagen'}
        onRetry={media.retry}
        className="w-56 sm:w-64 min-h-[120px] border border-dark-border rounded"
      />
    );
  }

  return (
    <div
      aria-busy={media.isLoading ? 'true' : undefined}
      style={
        media.isLoading && media.cachedDims
          ? { aspectRatio: `${media.cachedDims.width} / ${media.cachedDims.height}` }
          : undefined
      }
      className={`oomfy-media-frame relative self-start overflow-hidden rounded border border-dark-border ${
        media.isLoading ? `w-56 sm:w-64 ${media.cachedDims ? '' : 'aspect-[4/3]'}` : 'max-w-full'
      }`}
    >
      {media.isLoading && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center text-dark-muted/45">
          {isGif ? <Film className="w-5 h-5" /> : <ImageIcon className="w-5 h-5" />}
        </span>
      )}
      <img
        key={`${url}-${media.retryCount}`}
        ref={media.ref}
        src={url}
        alt={alt}
        width={media.cachedDims?.width}
        height={media.cachedDims?.height}
        loading={loadingProps.loading}
        decoding={loadingProps.decoding}
        onLoad={media.handleLoad}
        onError={media.handleError}
        onClick={() => onImageClick?.(url)}
        style={{ imageRendering: 'auto' }}
        className={`${sizeClass} max-w-full w-auto h-auto cursor-pointer object-contain object-left hover:opacity-95 block transition-opacity duration-150 motion-reduce:transition-none ${
          media.isLoading ? 'opacity-0' : 'opacity-100'
        }`}
      />
    </div>
  );
};

export const ChatMessageMedia: React.FC<Props> = ({ mediaUrls, gifUrl, onImageClick }) => {
  const safeGif = resolveMediaUrl(gifUrl);
  const images = (mediaUrls || []).map((u) => resolveMediaUrl(u)).filter((u): u is string => Boolean(u));
  const totalCount = (safeGif ? 1 : 0) + images.length;
  if (totalCount === 0) return null;

  return (
    <div className="mt-1.5 flex flex-col items-start gap-1.5 max-w-full sm:max-w-md">
      {safeGif && (
        <ChatMediaTile url={safeGif} alt="GIF" isGif isSingle={totalCount === 1} onImageClick={onImageClick} />
      )}
      {images.length > 0 && (
        <div className="flex flex-wrap items-start gap-1.5 w-full">
          {images.map((url, i) => (
            <ChatMediaTile key={`${url}-${i}`} url={url} alt="Adjunto" isSingle={totalCount === 1} onImageClick={onImageClick} />
          ))}
        </div>
      )}
    </div>
  );
};
