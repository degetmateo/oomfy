import React from 'react';
import { ImageOff, RotateCcw } from 'lucide-react';

interface MediaErrorFallbackProps {
  label?: string;
  variant?: 'default' | 'compact';
  onRetry?: (e: React.MouseEvent) => void;
  className?: string;
}

export const MediaErrorFallback: React.FC<MediaErrorFallbackProps> = ({
  label,
  variant = 'default',
  onRetry,
  className = '',
}) => {
  const isCompact = variant === 'compact';
  const text = label || (isCompact ? 'Error' : 'No se pudo cargar la imagen');

  return (
    <div
      role="status"
      data-media-error="true"
      data-no-card-nav="true"
      onMouseDown={(e) => {
        if (onRetry) e.stopPropagation();
      }}
      onClick={(e) => {
        if (onRetry) e.stopPropagation();
      }}
      className={`flex flex-col items-center justify-center gap-1.5 text-center font-mono text-dark-muted bg-dark-card/90 select-none ${
        isCompact ? 'p-1.5 text-[10px]' : 'p-4 text-xs'
      } ${className}`.trim()}
    >
      <ImageOff className={isCompact ? 'w-4 h-4 opacity-75 flex-shrink-0' : 'w-5 h-5 opacity-75 flex-shrink-0'} aria-hidden="true" />
      <span className={isCompact ? 'leading-tight line-clamp-2' : 'leading-snug'}>{text}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className={`mt-0.5 inline-flex items-center gap-1 border border-dark-border bg-dark-bg hover:border-brand-500 hover:text-brand-400 text-dark-text font-bold transition-colors pixel-button cursor-pointer ${
            isCompact ? 'px-2 py-0.5 text-[10px]' : 'px-3 py-1.5 text-xs min-h-[36px]'
          }`}
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          <span>Reintentar</span>
        </button>
      )}
    </div>
  );
};
