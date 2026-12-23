import React from 'react';
import { resolveMediaUrl } from '../../utils/mediaUrl.js';
import { useMediaLoadState } from '../../hooks/useMediaLoadState.js';

interface Props {
  src?: string | null;
  username?: string;
  sizeClass?: string;
  pixelSize?: number;
  className?: string;
  priority?: boolean;
  onClick?: (e: React.MouseEvent) => void;
}

const TAILWIND_SIZE_PX: Record<string, number> = {
  '5': 20,
  '6': 24,
  '7': 28,
  '8': 32,
  '9': 36,
  '10': 40,
  '11': 44,
  '12': 48,
  '14': 56,
  '16': 64,
  '20': 80,
  '24': 96,
  '28': 112,
  '32': 128,
};

export function resolveAvatarPixelSize(sizeClass: string, pixelSize?: number): number {
  if (typeof pixelSize === 'number' && pixelSize > 0) return Math.round(pixelSize);
  let maxPx = 0;
  const re = /(?:^|\s)(?:[a-z]+:)*w-(\d+)(?=\s|$)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(sizeClass)) !== null) {
    const px = TAILWIND_SIZE_PX[match[1]] ?? Number(match[1]) * 4;
    if (Number.isFinite(px) && px > maxPx) maxPx = px;
  }
  return maxPx > 0 ? maxPx : 48;
}

export const PixelAvatar: React.FC<Props> = ({
  src,
  username = 'OM',
  sizeClass = 'w-10 h-10',
  pixelSize,
  className = '',
  priority = false,
  onClick,
}) => {
  const initials = (username || 'OM').slice(0, 2).toUpperCase();
  const resolvedSrc = resolveMediaUrl(src);
  const media = useMediaLoadState<HTMLImageElement>({ src: resolvedSrc });
  const loadingProps = media.getImgLoadingProps(priority);
  const resolvedSize = resolveAvatarPixelSize(sizeClass, pixelSize);

  return (
    <div
      onClick={onClick}
      aria-busy={resolvedSrc && media.isLoading ? 'true' : undefined}
      className={`oomfy-media-frame ${sizeClass} aspect-square border border-dark-border bg-dark-bg flex items-center justify-center font-bold text-xs text-brand-400 flex-shrink-0 overflow-hidden select-none ${className}`}
    >
      {resolvedSrc && !media.isError ? (
        <img
          ref={media.ref}
          src={resolvedSrc}
          alt={username}
          width={resolvedSize}
          height={resolvedSize}
          loading={loadingProps.loading}
          decoding={loadingProps.decoding}
          {...(priority ? { fetchpriority: 'high' } : {})}
          onLoad={media.handleLoad}
          onError={media.handleError}
          style={{ imageRendering: 'auto' }}
          className={`block w-full h-full object-cover transition-opacity duration-150 motion-reduce:transition-none ${
            media.isLoading ? 'opacity-0' : 'opacity-100'
          }`}
          draggable={false}
        />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );
};
