import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ImageCropService } from '../../utils/ImageCropService.js';
import {
  computeFixedFrameSize,
  computeForcedOutputSize,
  computePanZoomSourceRect,
  Size2D,
} from '../../utils/panZoomCropMath.js';
import { useCropImageSource } from '../../hooks/useCropImageSource.js';
import { usePanZoomInteraction } from '../../hooks/usePanZoomInteraction.js';
import { useNativeModalDialog } from './useNativeModalDialog.js';
import { FixedFrameCropperModalProps } from './fixedFrameCropperTypes.js';

interface Options extends FixedFrameCropperModalProps {
  fallbackStageWidth: number;
  fallbackStageHeight: number;
  stagePadding?: number;
  enableWheelZoom?: boolean;
}

export function useFixedFrameCropperState({
  file,
  isOpen,
  onClose,
  onCrop,
  aspectRatio,
  maxOutputWidth,
  maxOutputHeight,
  fallbackStageWidth,
  fallbackStageHeight,
  stagePadding = 24,
  enableWheelZoom = false,
}: Options) {
  const titleId = useId();
  const imgRef = useRef<HTMLImageElement>(null);
  const [stageSize, setStageSize] = useState<Size2D>({
    width: fallbackStageWidth,
    height: fallbackStageHeight,
  });
  const [naturalSize, setNaturalSize] = useState<Size2D | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [cropError, setCropError] = useState<string | null>(null);

  const active = Boolean(isOpen && file);
  const dialogRef = useNativeModalDialog(active, onClose);
  const { status, imageSrc, safeFile, errorInfo, handleImageError, retry } = useCropImageSource(file, isOpen);

  const frameSize = useMemo(
    () => computeFixedFrameSize(stageSize, aspectRatio, stagePadding),
    [stageSize, aspectRatio, stagePadding]
  );

  const isStageReady = Boolean(active && status === 'ready' && imageSrc);
  const panZoom = usePanZoomInteraction({ naturalSize, frameSize, isReady: isStageReady, enableWheelZoom });
  const { reset: resetPanZoom, stageRef } = panZoom;

  useEffect(() => {
    setNaturalSize(null);
    setCropError(null);
    resetPanZoom();
  }, [file, isOpen, imageSrc, aspectRatio, resetPanZoom]);

  useEffect(() => {
    const el = stageRef.current;
    if (!active || !el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [active, status, stageRef]);

  const handleImageLoad = useCallback(() => {
    const img = imgRef.current;
    if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;
    setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
    resetPanZoom();
  }, [resetPanZoom]);

  useEffect(() => {
    if (status === 'ready' && imageSrc && imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      handleImageLoad();
    }
  }, [status, imageSrc, handleImageLoad]);

  const handleUseOriginal = () => { if (safeFile) onCrop(safeFile); };

  const handleConfirmCrop = async () => {
    if (!imgRef.current || !naturalSize || isProcessing || !safeFile) return;
    setIsProcessing(true);
    setCropError(null);
    try {
      const srcRect = computePanZoomSourceRect(naturalSize, frameSize, { x: panZoom.transform.x, y: panZoom.transform.y }, panZoom.transform.zoom);
      const outputSize = computeForcedOutputSize(srcRect, aspectRatio, { width: maxOutputWidth, height: maxOutputHeight });
      onCrop(await ImageCropService.cropFromNaturalRect(imgRef.current, srcRect, outputSize, safeFile));
    } catch (err) {
      setCropError(err instanceof Error ? err.message : 'No se pudo recortar la imagen.');
    } finally {
      setIsProcessing(false);
    }
  };

  const canUseOriginalFallback = Boolean(status === 'unpreviewable' && errorInfo?.canUseOriginal);

  return {
    titleId, active, dialogRef, imgRef, status, imageSrc, errorInfo,
    stageSize, frameSize, naturalSize, isProcessing, cropError, canUseOriginalFallback,
    panZoom, handleImageLoad, handleImageError, retry, handleUseOriginal, handleConfirmCrop,
  };
}
