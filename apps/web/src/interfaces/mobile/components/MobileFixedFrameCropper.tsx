import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useDarkOverlayChrome } from '../../../hooks/useDarkOverlayChrome.js';
import { FixedFrameCropControls } from '../../../components/common/FixedFrameCropControls.js';
import { FixedFrameCropStage } from '../../../components/common/FixedFrameCropStage.js';
import { ImageCropperFallback } from '../../../components/common/ImageCropperFallback.js';
import { FixedFrameCropperModalProps } from '../../shared/fixedFrameCropperTypes.js';
import { useFixedFrameCropperState } from '../../shared/useFixedFrameCropperState.js';

export const MobileFixedFrameCropper: React.FC<FixedFrameCropperModalProps> = (props) => {
  const { file, onClose, aspectLabel, title = 'Recortar imagen' } = props;
  const state = useFixedFrameCropperState({
    ...props,
    fallbackStageWidth: 360,
    fallbackStageHeight: 420,
    stagePadding: 16,
    enableWheelZoom: false,
  });
  useDarkOverlayChrome(state.active, { mode: 'opaque', opacity: 1, color: '#0c0c0c' });

  if (!state.active || !file) return null;

  const modal = (
    <dialog
      ref={state.dialogRef}
      aria-labelledby={state.titleId}
      data-cropper-modal="true"
      data-cropper-mode="fixed-frame"
      data-cropper-surface="mobile"
      data-no-card-nav="true"
      data-no-swipe="true"
      data-on-dark="true"
      className="oomfy-cropper-dialog oomfy-cropper-dialog--mobile bg-[#0c0c0c] text-white flex-col overflow-hidden font-mono select-none"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); } }}
      onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); }}
    >
      <div className="flex-shrink-0 flex items-center justify-between gap-2 px-2 pb-1.5 pt-[calc(0.375rem+env(safe-area-inset-top,0px))] border-b border-dark-border bg-dark-bg">
        <button type="button" onClick={onClose} aria-label="Cerrar" className="min-w-[44px] min-h-[44px] flex items-center justify-center text-dark-muted hover:text-white touch-manipulation">
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
        <h1 id={state.titleId} className="font-bold text-white text-xs tracking-wider uppercase truncate">{title}</h1>
        <span className="min-w-[44px]" aria-hidden="true" />
      </div>
      <div className="relative flex-1 min-h-0 bg-[#0c0c0c] flex items-center justify-center overflow-hidden">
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
          <button type="button" onClick={state.handleUseOriginal} className="min-h-[44px] px-2 flex-shrink-0 underline font-bold text-white hover:text-brand-400 touch-manipulation">Usar sin recortar</button>
        </div>
      )}
      {state.status === 'ready' && (
        <FixedFrameCropControls
          variant="mobile"
          aspectLabel={aspectLabel}
          zoom={state.panZoom.transform.zoom}
          onZoomChange={state.panZoom.setZoomCentered}
          onStepZoom={state.panZoom.stepZoom}
          onReset={state.panZoom.reset}
        />
      )}
      <div className="flex-shrink-0 flex items-center gap-2 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] border-t border-dark-border bg-dark-bg">
        <button type="button" onClick={onClose} className="flex-1 min-h-[44px] px-3 py-2 text-xs border border-dark-border text-dark-muted hover:text-white pixel-button touch-manipulation">Cancelar</button>
        {state.canUseOriginalFallback ? (
          <button type="button" onClick={state.handleUseOriginal} className="flex-1 min-h-[44px] px-4 py-2 text-xs font-bold text-black bg-brand-500 hover:bg-brand-400 pixel-button touch-manipulation">Usar sin recortar</button>
        ) : (
          <button type="button" onClick={state.handleConfirmCrop} disabled={state.isProcessing || state.status !== 'ready' || !state.naturalSize} className="flex-1 min-h-[44px] px-4 py-2 text-xs font-bold text-black bg-brand-500 hover:bg-brand-400 pixel-button disabled:opacity-50 touch-manipulation">
            {state.isProcessing ? 'Procesando...' : 'Confirmar recorte'}
          </button>
        )}
      </div>
    </dialog>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
