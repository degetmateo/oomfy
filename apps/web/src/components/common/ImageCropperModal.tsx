import React, { useState, useEffect, useRef, useId, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { ImageCropService } from '../../utils/ImageCropService.js';
import { computeInitialCropRect } from '../../utils/canvasCropHelper.js';
import { useCropBox } from '../../hooks/useCropBox.js';
import { useCropImageSource } from '../../hooks/useCropImageSource.js';
import { useDarkOverlayChrome } from '../../hooks/useDarkOverlayChrome.js';
import { useNativeModalDialog } from '../../interfaces/shared/useNativeModalDialog.js';
import { CropBoxView } from './CropBoxView.js';
import { ImageCropperControls } from './ImageCropperControls.js';
import { ImageCropperFallback } from './ImageCropperFallback.js';

interface Props {
  file: File | null;
  isOpen: boolean;
  onClose: () => void;
  onCrop: (croppedFile: File) => void;
  aspectRatio?: number | 'free';
  title?: string;
  allowAspectChange?: boolean;
}

export const ImageCropperModal: React.FC<Props> = ({
  file, isOpen, onClose, onCrop, aspectRatio: initialAspect = 1, title = 'Recortar imagen', allowAspectChange = true,
}) => {
  const titleId = useId();
  const [aspect, setAspect] = useState<number | 'free'>(initialAspect);
  const [bounds, setBounds] = useState<{ width: number; height: number } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [cropError, setCropError] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const active = Boolean(isOpen && file);
  const dialogRef = useNativeModalDialog(active, onClose);
  const { status, imageSrc, safeFile, errorInfo, handleImageError, retry } = useCropImageSource(file, isOpen);
  useDarkOverlayChrome(active, { mode: 'scrim', opacity: 0.8 });
  const { crop, setCrop, selectAll, onDragStart, onDragMove, onDragEnd } = useCropBox({
    bounds: bounds || { width: 340, height: 260 },
    aspectRatio: aspect,
  });

  useEffect(() => {
    setAspect(initialAspect);
    setBounds(null);
    setCropError(null);
  }, [file, isOpen, initialAspect]);

  useEffect(() => { setBounds(null); setCropError(null); }, [imageSrc]);

  const handleImageLoad = useCallback(() => {
    const img = imgRef.current;
    if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;
    const rect = img.getBoundingClientRect();
    let w = Math.round(rect.width || img.clientWidth);
    let h = Math.round(rect.height || img.clientHeight);
    if (!w || !h) {
      const scale = Math.min(440 / img.naturalWidth, 360 / img.naturalHeight, 1);
      w = Math.max(1, Math.round(img.naturalWidth * scale));
      h = Math.max(1, Math.round(img.naturalHeight * scale));
    }
    setBounds({ width: w, height: h });
    setCrop(computeInitialCropRect(w, h, aspect));
  }, [aspect, setCrop]);

  useEffect(() => {
    if (status === 'ready' && imageSrc && imgRef.current?.complete && imgRef.current.naturalWidth > 0) handleImageLoad();
  }, [status, imageSrc, handleImageLoad]);

  if (!active || !file) return null;

  const handleUseOriginal = () => { if (safeFile) onCrop(safeFile); };
  const handleConfirmCrop = async () => {
    if (!imgRef.current || !bounds || isProcessing || !safeFile) return;
    setIsProcessing(true);
    setCropError(null);
    try {
      onCrop(await ImageCropService.cropFromRect(imgRef.current, bounds, crop, safeFile));
    } catch (err) {
      setCropError(err instanceof Error ? err.message : 'No se pudo recortar la imagen.');
    } finally {
      setIsProcessing(false);
    }
  };

  const canUseOriginalFallback = Boolean(status === 'unpreviewable' && errorInfo?.canUseOriginal);

  const modal = (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      data-cropper-modal="true"
      data-no-card-nav="true"
      data-no-swipe="true"
      className="oomfy-cropper-dialog w-[calc(100%-2rem)] max-w-lg p-0 m-auto bg-dark-card border-2 border-dark-border shadow-pixel flex-col overflow-hidden font-mono select-none"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); } }}
      onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); }}
    >
      <div className="flex items-center justify-between p-3 border-b-2 border-dark-border bg-dark-bg">
        <h1 id={titleId} className="font-bold text-white text-xs tracking-wider uppercase">{title}</h1>
        <button type="button" onClick={onClose} aria-label="Cerrar" className="min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center hover:bg-dark-border text-dark-muted hover:text-white"><X className="w-4 h-4" aria-hidden="true" /></button>
      </div>
      <div className="relative min-h-[260px] max-h-[380px] bg-[#0e0e0e] flex items-center justify-center overflow-hidden p-2">
        {status === 'ready' && imageSrc ? (
          <div className="relative inline-block overflow-hidden" style={bounds ? { width: bounds.width, height: bounds.height } : undefined}>
            <img ref={imgRef} src={imageSrc} alt="Para recortar" onLoad={handleImageLoad} onError={handleImageError} draggable={false} className="max-h-[360px] max-w-full object-contain pointer-events-none block mx-auto" />
            {bounds && <CropBoxView crop={crop} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd} />}
          </div>
        ) : (
          <ImageCropperFallback isLoading={status === 'loading' || status === 'idle'} fileName={file.name} errorInfo={errorInfo} onUseOriginal={handleUseOriginal} onRetry={retry} />
        )}
      </div>
      {cropError && (
        <div role="alert" className="flex items-center justify-between gap-2 px-3 py-2 bg-red-950/60 border-t border-red-500/40 text-[11px] text-red-200">
          <span className="truncate">{cropError}</span>
          <button type="button" onClick={handleUseOriginal} className="flex-shrink-0 underline font-bold text-white hover:text-brand-400">Usar sin recortar</button>
        </div>
      )}
      {status === 'ready' && <ImageCropperControls aspectRatio={aspect} onAspectChange={(a) => { setAspect(a); selectAll(); }} onSelectAll={selectAll} onReset={handleImageLoad} allowAspectChange={allowAspectChange} />}
      <div className="flex items-center justify-end gap-2 p-3 border-t border-dark-border bg-dark-bg">
        <button type="button" onClick={onClose} className="min-h-[44px] px-3 py-1.5 text-xs border border-dark-border text-dark-muted hover:text-white pixel-button">Cancelar</button>
        {canUseOriginalFallback ? (
          <button type="button" onClick={handleUseOriginal} className="min-h-[44px] px-4 py-1.5 text-xs font-bold text-black bg-brand-500 hover:bg-brand-400 pixel-button">Usar sin recortar</button>
        ) : (
          <button type="button" onClick={handleConfirmCrop} disabled={isProcessing || status !== 'ready' || !bounds} className="min-h-[44px] px-4 py-1.5 text-xs font-bold text-black bg-brand-500 hover:bg-brand-400 pixel-button disabled:opacity-50">
            {isProcessing ? 'Procesando...' : 'Confirmar recorte'}
          </button>
        )}
      </div>
    </dialog>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
