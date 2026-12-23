import React from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { useMediaLoadState } from '../../hooks/useMediaLoadState.js';
import { MediaErrorFallback } from './MediaErrorFallback.js';

interface CachedMediaImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  wrapperClassName?: string;
  errorLabel?: string;
  errorVariant?: 'default' | 'compact';
  allowRetry?: boolean;
  priority?: boolean;
  referrerPolicy?: ReferrerPolicy;
  fetchPriority?: 'high' | 'low' | 'auto';
  width?: number;
  height?: number;
  style?: React.CSSProperties;
  draggable?: boolean;
  onClick?: (e: React.MouseEvent<HTMLImageElement>) => void;
  onError?: () => void;
  showLoadingIcon?: boolean;
  children?: React.ReactNode;
}

export const CachedMediaImage: React.FC<CachedMediaImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  wrapperClassName = 'relative w-full h-full overflow-hidden',
  errorLabel,
  errorVariant = 'compact',
  allowRetry = false,
  priority = false,
  referrerPolicy,
  fetchPriority,
  width,
  height,
  style,
  draggable,
  onClick,
  onError,
  showLoadingIcon = false,
  children,
}) => {
  const media = useMediaLoadState<HTMLImageElement>({ src, referrerPolicy });
  const loadingProps = media.getImgLoadingProps(priority);
  const resolvedFetchPriority = fetchPriority ?? (priority ? 'high' : undefined);

  if (!src) return null;

  return (
    <div
      className={`oomfy-media-frame ${wrapperClassName}`.trim()}
      aria-busy={media.isLoading ? 'true' : undefined}
    >
      {media.isError ? (
        <MediaErrorFallback
          label={errorLabel}
          variant={errorVariant}
          onRetry={allowRetry ? media.retry : undefined}
          className="w-full h-full"
        />
      ) : (
        <>
          {showLoadingIcon && media.isLoading && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center text-dark-muted/50"
            >
              <ImageIcon className="w-5 h-5" />
            </span>
          )}
          <img
            key={`${src}-${media.retryCount}`}
            ref={media.ref}
            src={src}
            alt={alt}
            width={width ?? media.cachedDims?.width}
            height={height ?? media.cachedDims?.height}
            referrerPolicy={referrerPolicy}
            draggable={draggable}
            style={style}
            loading={loadingProps.loading}
            decoding={loadingProps.decoding}
            {...(resolvedFetchPriority ? { fetchpriority: resolvedFetchPriority } : {})}
            onClick={onClick}
            onLoad={media.handleLoad}
            onError={() => {
              media.handleError();
              onError?.();
            }}
            className={`${className} transition-opacity duration-150 motion-reduce:transition-none ${
              media.isLoading ? 'opacity-0' : 'opacity-100'
            }`.trim()}
          />
        </>
      )}
      {children}
    </div>
  );
};
