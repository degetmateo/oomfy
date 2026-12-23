import React from 'react';
import { Maximize2, RotateCcw } from 'lucide-react';

interface Props {
  aspectRatio: number | 'free';
  onAspectChange: (val: number | 'free') => void;
  onSelectAll: () => void;
  onReset: () => void;
  allowAspectChange?: boolean;
  variant?: 'desktop' | 'mobile';
}

const ASPECT_OPTIONS: Array<{ label: string; val: number | 'free' }> = [
  { label: 'Libre', val: 'free' },
  { label: '1:1', val: 1 },
  { label: '16:9', val: 16 / 9 },
  { label: '3:1', val: 3 },
];

export const ImageCropperControls: React.FC<Props> = ({
  aspectRatio,
  onAspectChange,
  onSelectAll,
  onReset,
  allowAspectChange = true,
  variant = 'desktop',
}) => {
  const isMobile = variant === 'mobile';
  const aspectBtnBase = isMobile
    ? 'min-h-[44px] min-w-[44px] px-3 text-xs border pixel-button touch-manipulation whitespace-nowrap flex-shrink-0'
    : 'px-2 py-0.5 text-[10px] border pixel-button';
  const actionBtnBase = isMobile
    ? 'min-h-[44px] min-w-[44px] px-3 border border-dark-border hover:border-brand-500 text-dark-muted hover:text-brand-400 pixel-button flex items-center justify-center gap-1.5 text-xs touch-manipulation'
    : 'px-2 py-0.5 border border-dark-border hover:border-brand-500 text-dark-muted hover:text-brand-400 pixel-button flex items-center gap-1 text-[10px]';
  const resetBtnClass = isMobile
    ? 'min-h-[44px] min-w-[44px] flex items-center justify-center border border-dark-border hover:border-gray-500 text-dark-muted hover:text-white pixel-button touch-manipulation'
    : 'p-1 border border-dark-border hover:border-gray-500 text-dark-muted hover:text-white pixel-button';

  return (
    <div className={`flex flex-col gap-2 bg-dark-bg border-t border-dark-border text-xs select-none ${isMobile ? 'px-3 py-2.5' : 'p-3'}`}>
      <div className={`flex items-center justify-between gap-2 ${isMobile ? 'flex-col items-stretch' : 'flex-wrap'}`}>
        {allowAspectChange && (
          <div className={`flex items-center gap-1.5 ${isMobile ? 'overflow-x-auto pb-0.5' : ''}`}>
            <span className="text-[10px] text-dark-muted uppercase font-bold mr-1 flex-shrink-0">Aspecto:</span>
            {ASPECT_OPTIONS.map((item) => (
              <button
                key={item.label}
                type="button"
                aria-pressed={aspectRatio === item.val}
                onClick={() => onAspectChange(item.val)}
                className={`${aspectBtnBase} ${
                  aspectRatio === item.val
                    ? 'border-brand-500 text-brand-400 bg-brand-950/40'
                    : 'border-dark-border text-dark-muted hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        <div className={`flex items-center gap-1.5 ${isMobile ? 'justify-between' : 'ml-auto'}`}>
          <button
            type="button"
            onClick={onSelectAll}
            title="Seleccionar toda la imagen"
            className={`${actionBtnBase} ${isMobile ? 'flex-1' : ''}`}
          >
            <Maximize2 className={isMobile ? 'w-4 h-4' : 'w-3 h-3'} aria-hidden="true" />
            <span>Toda la imagen</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            title="Restablecer selección"
            aria-label="Restablecer selección"
            className={resetBtnClass}
          >
            <RotateCcw className={isMobile ? 'w-4 h-4' : 'w-3 h-3'} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
