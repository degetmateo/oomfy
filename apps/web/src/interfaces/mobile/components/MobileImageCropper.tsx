import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useDarkOverlayChrome } from '../../../hooks/useDarkOverlayChrome.js';
import { CropBoxView } from '../../../components/common/CropBoxView.js';
import { ImageCropperControls } from '../../../components/common/ImageCropperControls.js';
import { ImageCropperFallback } from '../../../components/common/ImageCropperFallback.js';
import { ImageCropperModalProps } from '../../shared/imageCropperTypes.js';
import { useImageCropperState } from '../../shared/useImageCropperState.js';

export const MobileImageCropper: React.FC<ImageCropperModalProps> = (props) => {
  const { file, onClose, title = 'Recortar imagen', allowAspectChange = true } = props;
  const state = useImageCropperState({ ...props, fallbackMaxWidth: 360, fallbackMaxHeight: 420 });
  useDarkOverlayChrome(state.active, { mode: 'opaque', opacity: 1, color: '#0c0c0c' });

  if (!state.active || !file) return null;

  const modal = (
    <dialog
      ref={state.dialogRef}
      aria-labelledby={state.titleId}
      data-cropper-modal="true"
      data-cropper-surface="mobile"
      data-no-card-nav="true"
      data-no-swipe="true"
      data-on-dark="true"
      className="oomfy-cropper-dialog oomfy-cropper-dialog--mobile bg-[#0c0c0c] text-white flex-col overflow-hidden font-mono select-none"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); } }}
      onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); }}
    >
      <div className="flex items-center justify-between gap-2 px-2 pb-1.5 pt-[calc(0.375rem+env(safe-area-inset-top,0px))] border-b border-dark-border bg-dark-bg">
        <button type="button" onClick={onClose} aria-label="Cerrar" className="min-w-[44px] min-h-[44px] flex items-center justify-center text-dark-muted hover:text-white touch-manipulation">
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
        <h1 id={state.titleId} className="font-bold text-white text-xs tracking-wider uppercase truncate">{title}</h1>
        <span className="min-w-[44px]" aria-hidden="true" />
      </div>
      <div className="relative flex-1 min-h-0 bg-[#0c0c0c] flex items-center justify-center overflow-hidden p-3">
        {state.status === 'ready' && state.imageSrc ? (
          <div className="relative inline-block overflow-hidden" style={state.bounds ? { width: state.bounds.width, height: state.bounds.height } : undefined}>
            <img ref={state.imgRef} src={state.imageSrc} alt="Para recortar" onLoad={state.handleImageLoad} onError={state.handleImageError} draggable={false} className="max-h-[calc(100dvh-15rem)] max-w-[calc(100vw-1.5rem)] object-contain pointer-events-none block mx-auto" />
            {state.bounds && <CropBoxView crop={state.crop} onDragStart={state.onDragStart} onDragMove={state.onDragMove} onDragEnd={state.onDragEnd} />}
          </div>
        ) : (
          <ImageCropperFallback isLoading={state.status === 'loading' || state.status === 'idle'} fileName={file.name} errorInfo={state.errorInfo} onUseOriginal={state.handleUseOriginal} onRetry={state.retry} />
        )}
      </div>
      {state.cropError && (
        <div role="alert" className="flex items-center justify-between gap-2 px-3 py-2 bg-red-950/60 border-t border-red-500/40 text-[11px] text-red-200">
          <span className="truncate">{state.cropError}</span>
          <button type="button" onClick={state.handleUseOriginal} className="min-h-[44px] px-2 flex-shrink-0 underline font-bold text-white hover:text-brand-400 touch-manipulation">Usar sin recortar</button>
        </div>
      )}
      {state.status === 'ready' && (
        <ImageCropperControls
          variant="mobile"
          aspectRatio={state.aspect}
          onAspectChange={state.handleAspectChange}
          onSelectAll={state.selectAll}
          onReset={state.handleImageLoad}
          allowAspectChange={allowAspectChange}
        />
      )}
      <div className="flex items-center gap-2 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] border-t border-dark-border bg-dark-bg">
        <button type="button" onClick={onClose} className="flex-1 min-h-[44px] px-3 py-2 text-xs border border-dark-border text-dark-muted hover:text-white pixel-button touch-manipulation">Cancelar</button>
        {state.canUseOriginalFallback ? (
          <button type="button" onClick={state.handleUseOriginal} className="flex-1 min-h-[44px] px-4 py-2 text-xs font-bold text-black bg-brand-500 hover:bg-brand-400 pixel-button touch-manipulation">Usar sin recortar</button>
        ) : (
          <button type="button" onClick={state.handleConfirmCrop} disabled={state.isProcessing || state.status !== 'ready' || !state.bounds} className="flex-1 min-h-[44px] px-4 py-2 text-xs font-bold text-black bg-brand-500 hover:bg-brand-400 pixel-button disabled:opacity-50 touch-manipulation">
            {state.isProcessing ? 'Procesando...' : 'Confirmar recorte'}
          </button>
        )}
      </div>
    </dialog>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
