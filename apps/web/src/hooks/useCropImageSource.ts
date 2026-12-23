import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isBackendSupportedImageMime,
  isHeicLikeFile,
  materializeLocalFile,
  readBlobAsDataUrl,
} from '../utils/localImageFileHelper.js';

export type CropLoadStatus = 'idle' | 'loading' | 'ready' | 'unpreviewable';
export type CropDecodeStage = 'blob' | 'data-url' | 'bitmap-canvas';

export interface CropFallbackInfo {
  canUseOriginal: boolean;
  reason: 'unsupported-format' | 'decode-failed' | 'unreadable';
  title: string;
  message: string;
}

async function decodeWithImageBitmap(blob: Blob): Promise<string> {
  if (typeof createImageBitmap !== 'function') throw new Error('createImageBitmap unavailable');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    bitmap = await createImageBitmap(blob);
  }
  const canvas = document.createElement('canvas');
  try {
    const maxDim = 1600;
    const scale = Math.min(maxDim / Math.max(1, bitmap.width), maxDim / Math.max(1, bitmap.height), 1);
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    if (!dataUrl || !dataUrl.startsWith('data:image/')) throw new Error('Empty bitmap data URL');
    return dataUrl;
  } finally {
    bitmap.close?.();
    canvas.width = 0;
    canvas.height = 0;
  }
}

function buildFallbackInfo(target: File, sniffedMime: string | null): CropFallbackInfo {
  const canUseOriginal = isBackendSupportedImageMime(sniffedMime || target.type) || isHeicLikeFile(target, sniffedMime);
  if (isHeicLikeFile(target, sniffedMime)) {
    return {
      canUseOriginal: true,
      reason: 'unsupported-format',
      title: 'Vista previa no disponible (HEIC/HEIF)',
      message: 'Este navegador no soporta recortar archivos HEIC/HEIF localmente, pero puedes subir la imagen original sin recortar.',
    };
  }
  if (canUseOriginal) {
    return {
      canUseOriginal: true,
      reason: 'decode-failed',
      title: 'No se pudo previsualizar para recortar',
      message: 'Tu navegador bloqueó o no pudo renderizar la vista previa local (por ejemplo, por escudos de privacidad o memoria). Puedes reintentar o usar la imagen original sin recortar.',
    };
  }
  return {
    canUseOriginal: false,
    reason: 'unsupported-format',
    title: 'Formato de imagen no compatible',
    message: 'Usa una imagen JPG, PNG, WEBP, HEIC o GIF válida.',
  };
}

export function useCropImageSource(file: File | null, isOpen: boolean) {
  const [status, setStatus] = useState<CropLoadStatus>('idle');
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [safeFile, setSafeFile] = useState<File | null>(null);
  const [errorInfo, setErrorInfo] = useState<CropFallbackInfo | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const stageRef = useRef<CropDecodeStage>('blob');
  const blobUrlRef = useRef<string | null>(null);
  const activeFileRef = useRef<File | null>(null);
  const sniffedMimeRef = useRef<string | null>(null);
  const runIdRef = useRef(0);

  const revokeActiveBlob = useCallback(() => {
    if (blobUrlRef.current && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(blobUrlRef.current);
    }
    blobUrlRef.current = null;
  }, []);

  const runFallback = useCallback(async (fromStage: CropDecodeStage, runId: number) => {
    const target = activeFileRef.current;
    if (!target || runId !== runIdRef.current) return;
    revokeActiveBlob();

    if (fromStage === 'blob') {
      try {
        const dataUrl = await readBlobAsDataUrl(target);
        if (runId !== runIdRef.current) return;
        stageRef.current = 'data-url';
        setImageSrc(dataUrl);
        setStatus('ready');
        return;
      } catch { /* proceed to bitmap-canvas */ }
    }
    if (fromStage === 'blob' || fromStage === 'data-url') {
      try {
        const dataUrl = await decodeWithImageBitmap(target);
        if (runId !== runIdRef.current) return;
        stageRef.current = 'bitmap-canvas';
        setImageSrc(dataUrl);
        setStatus('ready');
        return;
      } catch { /* proceed to unpreviewable */ }
    }
    if (runId !== runIdRef.current) return;
    setImageSrc(null);
    setStatus('unpreviewable');
    setErrorInfo(buildFallbackInfo(target, sniffedMimeRef.current));
  }, [revokeActiveBlob]);

  useEffect(() => {
    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    revokeActiveBlob();

    if (!isOpen || !file) {
      activeFileRef.current = null;
      sniffedMimeRef.current = null;
      setSafeFile(null);
      setImageSrc(null);
      setErrorInfo(null);
      setStatus('idle');
      return;
    }

    setStatus('loading');
    setImageSrc(null);
    setErrorInfo(null);
    setSafeFile(file);
    activeFileRef.current = file;
    sniffedMimeRef.current = null;
    stageRef.current = 'blob';

    void (async () => {
      const result = await materializeLocalFile(file);
      if (runId !== runIdRef.current) return;
      if (result.unreadable) {
        setStatus('unpreviewable');
        setErrorInfo({
          canUseOriginal: false,
          reason: 'unreadable',
          title: 'No se pudo leer el archivo',
          message: 'El navegador o el sistema no permitió leer la imagen seleccionada. Intenta elegirla nuevamente desde tu galería local.',
        });
        return;
      }
      activeFileRef.current = result.file;
      sniffedMimeRef.current = result.sniffedMime;
      setSafeFile(result.file);

      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        try {
          const url = URL.createObjectURL(result.file);
          blobUrlRef.current = url;
          stageRef.current = 'blob';
          setImageSrc(url);
          setStatus('ready');
          return;
        } catch { /* fall through to data-url */ }
      }
      await runFallback('blob', runId);
    })();

    return () => {
      runIdRef.current += 1;
      revokeActiveBlob();
    };
  }, [file, isOpen, retryTick, revokeActiveBlob, runFallback]);

  const handleImageError = useCallback(() => {
    void runFallback(stageRef.current, runIdRef.current);
  }, [runFallback]);

  const retry = useCallback(() => setRetryTick((n) => n + 1), []);

  return { status, imageSrc, safeFile: safeFile ?? file, errorInfo, handleImageError, retry };
}
