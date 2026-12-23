import React from 'react';
import { AlertTriangle, ImageOff, Loader2, RotateCcw } from 'lucide-react';
import { CropFallbackInfo } from '../../hooks/useCropImageSource.js';

interface Props {
  isLoading: boolean;
  fileName?: string;
  errorInfo: CropFallbackInfo | null;
  onUseOriginal: () => void;
  onRetry: () => void;
}

export const ImageCropperFallback: React.FC<Props> = ({
  isLoading,
  fileName,
  errorInfo,
  onUseOriginal,
  onRetry,
}) => {
  if (isLoading) {
    return (
      <div role="status" aria-live="polite" className="flex flex-col items-center justify-center gap-3 p-6 text-center text-dark-muted min-h-[220px]">
        <Loader2 className="w-7 h-7 animate-spin text-brand-400" aria-hidden="true" />
        <p className="text-xs text-white font-bold">Cargando imagen...</p>
        {fileName && <p className="text-[11px] text-dark-muted truncate max-w-[260px]">{fileName}</p>}
      </div>
    );
  }

  if (!errorInfo) return null;

  const Icon = errorInfo.reason === 'unsupported-format' ? ImageOff : AlertTriangle;

  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 p-6 text-center min-h-[220px] max-w-sm">
      <div className="w-12 h-12 border border-dark-border bg-dark-card flex items-center justify-center text-amber-400">
        <Icon className="w-6 h-6" aria-hidden="true" />
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-bold text-white">{errorInfo.title}</p>
        <p className="text-[11px] text-dark-muted font-sans leading-relaxed">{errorInfo.message}</p>
      </div>
      {(errorInfo.canUseOriginal || errorInfo.reason !== 'unreadable') && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {errorInfo.canUseOriginal && (
            <button
              type="button"
              onClick={onUseOriginal}
              className="min-h-[44px] px-4 py-2 text-xs font-bold text-black bg-brand-500 hover:bg-brand-400 pixel-button"
            >
              Usar sin recortar
            </button>
          )}
          {errorInfo.reason !== 'unreadable' && (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[44px] px-3 py-2 text-xs border border-dark-border text-dark-muted hover:text-white pixel-button flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reintentar</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
