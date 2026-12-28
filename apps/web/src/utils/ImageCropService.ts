import {
  canvasToBlobWithFallback,
  getPreferredCropMime,
  normalizeOutputFilename,
} from './canvasBlobHelper.js';

export interface CropAreaRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function isGifFile(file: File): boolean {
  return file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');
}

export class ImageCropService {
  public static async cropFromNaturalRect(
    image: HTMLImageElement,
    srcRect: CropAreaRect,
    outputSize: { width: number; height: number },
    originalFile: File
  ): Promise<File> {
    if (isGifFile(originalFile)) return originalFile;
    if (image.naturalWidth <= 0 || image.naturalHeight <= 0) {
      throw new Error('La imagen aún no está lista para recortar.');
    }

    const srcX = Math.max(0, Math.min(image.naturalWidth - 1, Math.round(srcRect.x)));
    const srcY = Math.max(0, Math.min(image.naturalHeight - 1, Math.round(srcRect.y)));
    const srcW = Math.max(1, Math.min(image.naturalWidth - srcX, Math.round(srcRect.width)));
    const srcH = Math.max(1, Math.min(image.naturalHeight - srcY, Math.round(srcRect.height)));
    const outW = Math.max(1, Math.round(outputSize.width));
    const outH = Math.max(1, Math.round(outputSize.height));

    const canvas = document.createElement('canvas');
    try {
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No se pudo inicializar el contexto 2D de canvas.');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, srcX, srcY, srcW, srcH, 0, 0, canvas.width, canvas.height);

      const { blob, mimeType } = await canvasToBlobWithFallback(canvas, getPreferredCropMime(originalFile.type));
      return new File([blob], normalizeOutputFilename(originalFile.name, mimeType), {
        type: mimeType,
        lastModified: Date.now(),
      });
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  public static async cropFromRect(
    image: HTMLImageElement,
    renderedSize: { width: number; height: number },
    crop: CropAreaRect,
    originalFile: File
  ): Promise<File> {
    if (isGifFile(originalFile)) return originalFile;
    if (image.naturalWidth <= 0 || image.naturalHeight <= 0 || renderedSize.width <= 0 || renderedSize.height <= 0) {
      throw new Error('La imagen aún no está lista para recortar.');
    }

    const scaleX = image.naturalWidth / renderedSize.width;
    const scaleY = image.naturalHeight / renderedSize.height;
    const srcX = Math.max(0, Math.min(image.naturalWidth - 1, Math.round(crop.x * scaleX)));
    const srcY = Math.max(0, Math.min(image.naturalHeight - 1, Math.round(crop.y * scaleY)));
    const srcW = Math.max(1, Math.min(image.naturalWidth - srcX, Math.round(crop.width * scaleX)));
    const srcH = Math.max(1, Math.min(image.naturalHeight - srcY, Math.round(crop.height * scaleY)));

    const maxDim = 1600;
    let outW = srcW;
    let outH = srcH;
    if (outW > maxDim || outH > maxDim) {
      if (outW >= outH) {
        outH = Math.max(1, Math.round((outH * maxDim) / outW));
        outW = maxDim;
      } else {
        outW = Math.max(1, Math.round((outW * maxDim) / outH));
        outH = maxDim;
      }
    }

    return this.cropFromNaturalRect(image, { x: srcX, y: srcY, width: srcW, height: srcH }, { width: outW, height: outH }, originalFile);
  }

  public static calculateInitialScale(imgWidth: number, imgHeight: number, boxWidth: number, boxHeight: number): number {
    return Math.max(boxWidth / imgWidth, boxHeight / imgHeight);
  }
}
