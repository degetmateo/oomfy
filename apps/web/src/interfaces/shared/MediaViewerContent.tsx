import React from 'react';
import { Eye, EyeOff } from 'lucide-react';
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
  const isObscured = Boolean(item.warning && !item.isRevealed);
  const warningLabel = item.warning === 'spoiler' ? 'Spoiler' : 'Contenido sensible';
  const mediaClassName = `object-contain pointer-events-auto touch-none select-none ${
    isObscured ? 'blur-2xl scale-110 brightness-50 pointer-events-none' : ''
  } ${className}`.trim();

  const handleClick = (e: React.MouseEvent) => {
    if (stopClickPropagation) e.stopPropagation();
  };

  return (
    <div className="relative flex items-center justify-center max-w-full max-h-full">
      {item.isGifVideo ? (
        <video
          src={item.url}
          poster={item.posterUrl || undefined}
          autoPlay
          loop
          muted
          playsInline
          draggable={false}
          aria-label={item.alt || 'GIF animado ampliado'}
          onClick={handleClick}
          onDoubleClick={onDoubleClick}
          onDragStart={(e) => e.preventDefault()}
          style={transformStyle}
          className={mediaClassName}
        />
      ) : (
        <img
          src={item.url}
          alt={item.alt || 'Vista ampliada'}
          draggable={false}
          onClick={handleClick}
          onDoubleClick={onDoubleClick}
          onDragStart={(e) => e.preventDefault()}
          style={transformStyle}
          className={mediaClassName}
        />
      )}

      {isObscured && (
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
