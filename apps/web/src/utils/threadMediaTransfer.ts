import { LIMITS } from '@oomfy/shared';
import { extractMediaFromDataTransfer } from './composerMediaHelper.js';

export function resolveTransferAction(
  dt: DataTransfer | null | undefined,
  remainingSlots: number,
  gifCount: number,
  handlers: {
    onFiles: (files: File[]) => void;
    onGifUrl: (url: string) => void;
    onFeedback: (msg: string | null) => void;
    preventDefault: () => void;
    stopPropagation?: () => void;
    reportFeedback?: boolean;
  }
): void {
  const { files, url, rejectedCount } = extractMediaFromDataTransfer(dt);
  if (files.length > 0) {
    handlers.preventDefault();
    handlers.stopPropagation?.();
    if (remainingSlots <= 0) {
      if (handlers.reportFeedback) handlers.onFeedback(`Has alcanzado el límite de ${LIMITS.POST_IMAGES_MAX} archivos adjuntos.`);
      return;
    }
    handlers.onFiles(files);
    if (handlers.reportFeedback) {
      if (rejectedCount > 0 && files.length > remainingSlots) handlers.onFeedback('Algunos archivos se omitieron por formato o límite máximo.');
      else if (rejectedCount > 0) handlers.onFeedback('Algunos archivos no son imágenes/GIFs válidos y se omitieron.');
      else if (files.length > remainingSlots) handlers.onFeedback(`Solo se adjuntaron ${remainingSlots} de ${files.length} por el límite de ${LIMITS.POST_IMAGES_MAX}.`);
      else handlers.onFeedback(null);
    }
    return;
  }
  if (url) {
    handlers.preventDefault();
    handlers.stopPropagation?.();
    if (remainingSlots <= 0) {
      if (handlers.reportFeedback) handlers.onFeedback(`Has alcanzado el límite de ${LIMITS.POST_IMAGES_MAX} archivos adjuntos.`);
      return;
    }
    if (gifCount >= LIMITS.POST_IMAGES_MAX) {
      if (handlers.reportFeedback) handlers.onFeedback(`Has alcanzado el límite de ${LIMITS.POST_IMAGES_MAX} GIFs.`);
      return;
    }
    handlers.onGifUrl(url);
    if (handlers.reportFeedback) handlers.onFeedback(null);
    return;
  }
  if (rejectedCount > 0) {
    handlers.preventDefault();
    handlers.stopPropagation?.();
    if (handlers.reportFeedback) handlers.onFeedback('Solo se permiten imágenes y GIFs (PNG, JPG, WEBP o GIF).');
  }
}
