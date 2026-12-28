import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useDarkOverlayChrome } from '../../../hooks/useDarkOverlayChrome.js';
import { FixedFrameCropControls } from '../../../components/common/FixedFrameCropControls.js';
import { FixedFrameCropStage } from '../../../components/common/FixedFrameCropStage.js';
import { ImageCropperFallback } from '../../../components/common/ImageCropperFallback.js';
import { FixedFrameCropperModalProps } from '../../shared/fixedFrameCropperTypes.js';
import { useFixedFrameCropperState } from '../../shared/useFixedFrameCropperState.js';

export const DesktopFixedFrameCropper: React.FC<FixedFrameCropperModalProps> = (props) => {
  const { file, onClose, aspectLabel, title = 'Recortar imagen' } = props;
  const state = useFixedFrameCropperState({
    ...props,
    fallbackStageWidth: 620,
    fallbackStageHeight: 360,
    stagePadding: 28,
    enableWheelZoom: true,
  });
  useDarkOverlayChrome(state.active, { mode: 'scrim', opacity: 0.8 });

  if (!state.active || !file) return null;

  const modal = (
    <dialog
      ref={state.dialogRef}
      aria-labelledby={state.titleId}
      data-cropper-modal="true"
      data-cropper-mode="fixed-frame"
      data-cropper-surface="desktop"
      data-no-card-nav="true"
      data-no-swipe="true"
      className="oomfy-cropper-dialog w-[calc(100%-2rem)] max-w-2xl p-0 m-auto bg-dark-card border-2 border-dark-border shadow-pixel flex-col overflow-hidden font-mono select-none"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); } }}
      onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); }}
    >
      <div className="flex-shrink-0 flex items-center justify-between p-3 border-b-2 border-dark-border bg-dark-bg">
        <h1 id={state.titleId} className="font-bold text-white text-xs tracking-wider uppercase">{title}</h1>
        <button type="button" onClick={onClose} aria-label="Cerrar" className="min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center hover:bg-dark-border text-dark-muted hover:text-white">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      <div className="relative h-[min(56dvh,420px)] min-h-[280px] bg-[#0c0c0c] flex items-center justify-center overflow-hidden">
        {state.status === 'ready' && state.imageSrc ? (
          <FixedFrameCropStage
            stageRef={state.panZoom.stageRef}
            imgRef={state.imgRef}
            imageSrc={state.imageSrc}
            naturalSize={state.naturalSize}
            frameSize={state.frameSize}
            transform={state.panZoom.transform}
            isDragging={state.panZoom.isDragging}
            pointerHandlers={state.panZoom.pointerHandlers}
            onKeyDown={state.panZoom.onKeyDown}
            onImageLoad={state.handleImageLoad}
            onImageError={state.handleImageError}
          />
        ) : (
          <ImageCropperFallback
            isLoading={state.status === 'loading' || state.status === 'idle'}
            fileName={file.name}
            errorInfo={state.errorInfo}
            onUseOriginal={state.handleUseOriginal}
            onRetry={state.retry}
          />
        )}
      </div>
      {state.cropError && (
        <div role="alert" className="flex items-center justify-between gap-2 px-3 py-2 bg-red-950/60 border-t border-red-500/40 text-[11px] text-red-200">
          <span className="truncate">{state.cropError}</span>
          <button type="button" onClick={state.handleUseOriginal} className="flex-shrink-0 underline font-bold text-white hover:text-brand-400">Usar sin recortar</button>
        </div>
      )}
      {state.status === 'ready' && (
        <FixedFrameCropControls
          variant="desktop"
          aspectLabel={aspectLabel}
          zoom={state.panZoom.transform.zoom}
          onZoomChange={state.panZoom.setZoomCentered}
          onStepZoom={state.panZoom.stepZoom}
          onReset={state.panZoom.reset}
        />
      )}
      <div className="flex-shrink-0 flex items-center justify-end gap-2 p-3 border-t border-dark-border bg-dark-bg">
        <button type="button" onClick={onClose} className="min-h-[44px] px-3 py-1.5 text-xs border border-dark-border text-dark-muted hover:text-white pixel-button">Cancelar</button>
        {state.canUseOriginalFallback ? (
          <button type="button" onClick={state.handleUseOriginal} className="min-h-[44px] px-4 py-1.5 text-xs font-bold text-black bg-brand-500 hover:bg-brand-400 pixel-button">Usar sin recortar</button>
        ) : (
          <button type="button" onClick={state.handleConfirmCrop} disabled={state.isProcessing || state.status !== 'ready' || !state.naturalSize} className="min-h-[44px] px-4 py-1.5 text-xs font-bold text-black bg-brand-500 hover:bg-brand-400 pixel-button disabled:opacity-50">
            {state.isProcessing ? 'Procesando...' : 'Confirmar recorte'}
          </button>
        )}
      </div>
    </dialog>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
