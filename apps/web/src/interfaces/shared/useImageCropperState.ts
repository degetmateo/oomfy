import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ImageCropService } from '../../utils/ImageCropService.js';
import { computeInitialCropRect } from '../../utils/canvasCropHelper.js';
import { useCropBox } from '../../hooks/useCropBox.js';
import { useCropImageSource } from '../../hooks/useCropImageSource.js';
import { useNativeModalDialog } from './useNativeModalDialog.js';
import { ImageCropperModalProps } from './imageCropperTypes.js';

interface Options extends ImageCropperModalProps {
  fallbackMaxWidth?: number;
  fallbackMaxHeight?: number;
}

export function useImageCropperState({
  file,
  isOpen,
  onClose,
  onCrop,
  aspectRatio: initialAspect = 1,
  fallbackMaxWidth = 440,
  fallbackMaxHeight = 360,
}: Options) {
  const titleId = useId();
  const [aspect, setAspect] = useState<number | 'free'>(initialAspect);
  const [bounds, setBounds] = useState<{ width: number; height: number } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [cropError, setCropError] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const active = Boolean(isOpen && file);
  const dialogRef = useNativeModalDialog(active, onClose);
  const { status, imageSrc, safeFile, errorInfo, handleImageError, retry } = useCropImageSource(file, isOpen);
  const { crop, setCrop, selectAll, onDragStart, onDragMove, onDragEnd } = useCropBox({
    bounds: bounds || { width: 340, height: 260 },
    aspectRatio: aspect,
  });

  useEffect(() => {
    setAspect(initialAspect);
    setBounds(null);
    setCropError(null);
  }, [file, isOpen, initialAspect]);

  useEffect(() => {
    setBounds(null);
    setCropError(null);
  }, [imageSrc]);

  const handleImageLoad = useCallback(() => {
    const img = imgRef.current;
    if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;
    const rect = img.getBoundingClientRect();
    let w = Math.round(rect.width || img.clientWidth);
    let h = Math.round(rect.height || img.clientHeight);
    if (!w || !h) {
      const scale = Math.min(fallbackMaxWidth / img.naturalWidth, fallbackMaxHeight / img.naturalHeight, 1);
      w = Math.max(1, Math.round(img.naturalWidth * scale));
      h = Math.max(1, Math.round(img.naturalHeight * scale));
    }
    setBounds({ width: w, height: h });
    setCrop(computeInitialCropRect(w, h, aspect));
  }, [aspect, fallbackMaxHeight, fallbackMaxWidth, setCrop]);

  useEffect(() => {
    if (status === 'ready' && imageSrc && imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      handleImageLoad();
    }
  }, [status, imageSrc, handleImageLoad]);

  useEffect(() => {
    if (!active || status !== 'ready' || typeof window === 'undefined') return;
    window.addEventListener('resize', handleImageLoad);
    return () => window.removeEventListener('resize', handleImageLoad);
  }, [active, status, handleImageLoad]);

  const handleAspectChange = useCallback(
    (nextAspect: number | 'free') => {
      setAspect(nextAspect);
      if (bounds) setCrop(computeInitialCropRect(bounds.width, bounds.height, nextAspect));
    },
    [bounds, setCrop]
  );

  const handleUseOriginal = () => {
    if (safeFile) onCrop(safeFile);
  };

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

  return {
    titleId, active, dialogRef, imgRef, status, imageSrc, errorInfo,
    aspect, bounds, crop, isProcessing, cropError, canUseOriginalFallback,
    handleImageLoad, handleImageError, retry, handleAspectChange,
    selectAll, onDragStart, onDragMove, onDragEnd,
    handleUseOriginal, handleConfirmCrop,
  };
}
