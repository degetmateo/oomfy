const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
};

export function normalizeOutputFilename(originalName: string, mimeType: string): string {
  const ext = MIME_TO_EXT[mimeType] || 'jpg';
  const base = (originalName || 'image').trim() || 'image';
  if (new RegExp(`\\.${ext}$`, 'i').test(base)) return base;
  if (mimeType === 'image/jpeg' && /\.jpeg$/i.test(base)) return base;
  if (/\.[a-z0-9]{2,5}$/i.test(base)) return base.replace(/\.[a-z0-9]{2,5}$/i, `.${ext}`);
  return `${base}.${ext}`;
}

export function getPreferredCropMime(fileType: string): string {
  if (fileType === 'image/png') return 'image/png';
  if (fileType === 'image/webp') return 'image/webp';
  return 'image/jpeg';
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

export async function canvasToBlobWithFallback(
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
