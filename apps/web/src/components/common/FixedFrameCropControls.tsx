import React from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { MAX_PAN_ZOOM, MIN_PAN_ZOOM } from '../../utils/panZoomCropMath.js';

interface Props {
  aspectLabel: string;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onStepZoom: (delta: number) => void;
  onReset: () => void;
  variant?: 'desktop' | 'mobile';
}

export const FixedFrameCropControls: React.FC<Props> = ({
  aspectLabel,
  zoom,
  onZoomChange,
  onStepZoom,
  onReset,
  variant = 'desktop',
}) => {
  const isMobile = variant === 'mobile';
  const btnClass = isMobile
    ? 'min-w-[44px] min-h-[44px] flex items-center justify-center border border-dark-border hover:border-brand-500 text-dark-muted hover:text-white pixel-button touch-manipulation'
    : 'min-w-[36px] min-h-[36px] flex items-center justify-center border border-dark-border hover:border-brand-500 text-dark-muted hover:text-white pixel-button';
  const zoomPercent = `${Math.round(zoom * 100)}%`;

  return (
    <div className={`flex flex-col gap-2 bg-dark-bg border-t border-dark-border text-xs select-none ${isMobile ? 'px-3 py-2.5' : 'p-3'}`}>
      <div className="flex items-center justify-between gap-2 text-[11px] text-dark-muted">
        <span className="truncate">
          {isMobile ? 'Arrastra o pellizca para encuadrar' : 'Arrastra para encuadrar · Rueda para zoom'}
        </span>
        <span className="px-1.5 py-0.5 text-[10px] font-bold border border-brand-500/60 text-brand-400 bg-brand-950/40 flex-shrink-0">
          {aspectLabel}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onStepZoom(-0.2)}
          disabled={zoom <= MIN_PAN_ZOOM}
          aria-label="Alejar"
          className={`${btnClass} disabled:opacity-40`}
        >
          <Minus className="w-4 h-4" aria-hidden="true" />
        </button>
        <input
          type="range"
          min={MIN_PAN_ZOOM}
          max={MAX_PAN_ZOOM}
          step={0.01}
          value={zoom}
          onChange={(e) => onZoomChange(Number(e.target.value))}
          aria-label="Zoom"
          className="flex-1 min-w-0 h-6 accent-brand-500 cursor-pointer"
        />
        <button
          type="button"
          onClick={() => onStepZoom(0.2)}
          disabled={zoom >= MAX_PAN_ZOOM}
          aria-label="Acercar"
          className={`${btnClass} disabled:opacity-40`}
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
        </button>
        <span className="w-11 text-right text-[11px] text-white tabular-nums flex-shrink-0">{zoomPercent}</span>
        <button
          type="button"
          onClick={onReset}
          title="Restablecer encuadre"
          aria-label="Restablecer encuadre"
          className={btnClass}
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
