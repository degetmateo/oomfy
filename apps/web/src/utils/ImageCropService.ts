export interface CropAreaRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
};

function normalizeOutputFilename(originalName: string, mimeType: string): string {
  const ext = MIME_TO_EXT[mimeType] || 'jpg';
  const base = (originalName || 'image').trim() || 'image';
  if (new RegExp(`\\.${ext}$`, 'i').test(base)) return base;
  if (mimeType === 'image/jpeg' && /\.jpeg$/i.test(base)) return base;
  if (/\.[a-z0-9]{2,5}$/i.test(base)) return base.replace(/\.[a-z0-9]{2,5}$/i, `.${ext}`);
  return `${base}.${ext}`;
}

function dataUrlToBlob(dataUrl: string, fallbackMime: string): Blob | null {
  const match = dataUrl.match(/^data:([^;,]+);base64,(.+)$/);
  if (!match) return null;
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes.buffer as ArrayBuffer], { type: match[1] || fallbackMime });
}

function tryToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  if (typeof canvas.toBlob !== 'function') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

async function canvasToBlobWithFallback(
  canvas: HTMLCanvasElement,
  preferredMime: string
): Promise<{ blob: Blob; mimeType: string }> {
  const first = await tryToBlob(canvas, preferredMime, 0.95);
  if (first) return { blob: first, mimeType: first.type || preferredMime };

  if (preferredMime !== 'image/jpeg') {
    const jpegBlob = await tryToBlob(canvas, 'image/jpeg', 0.92);
    if (jpegBlob) return { blob: jpegBlob, mimeType: jpegBlob.type || 'image/jpeg' };
  }

  if (typeof canvas.toDataURL === 'function') {
    try {
      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const fallback = dataUrlToBlob(dataUrl, 'image/jpeg');
      if (fallback) return { blob: fallback, mimeType: 'image/jpeg' };
    } catch { /* throw below */ }
  }
  throw new Error('Error al generar la imagen recortada.');
}

export class ImageCropService {
  public static async cropFromRect(
    image: HTMLImageElement,
    renderedSize: { width: number; height: number },
    crop: CropAreaRect,
    originalFile: File
  ): Promise<File> {
    if (originalFile.type === 'image/gif' || originalFile.name.toLowerCase().endsWith('.gif')) {
      return originalFile;
    }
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

    const canvas = document.createElement('canvas');
    try {
      canvas.width = Math.max(1, outW);
      canvas.height = Math.max(1, outH);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No se pudo inicializar el contexto 2D de canvas.');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, srcX, srcY, srcW, srcH, 0, 0, canvas.width, canvas.height);

      const preferredMime = originalFile.type === 'image/png'
        ? 'image/png'
        : originalFile.type === 'image/webp'
          ? 'image/webp'
          : 'image/jpeg';
      const { blob, mimeType } = await canvasToBlobWithFallback(canvas, preferredMime);
      const outName = normalizeOutputFilename(originalFile.name, mimeType);
      return new File([blob], outName, { type: mimeType, lastModified: Date.now() });
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  public static calculateInitialScale(imgWidth: number, imgHeight: number, boxWidth: number, boxHeight: number): number {
    return Math.max(boxWidth / imgWidth, boxHeight / imgHeight);
  }
}
