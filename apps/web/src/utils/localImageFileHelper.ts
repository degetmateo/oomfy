const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heis', 'heim']);
const AVIF_BRANDS = new Set(['avif', 'avis']);
const BACKEND_SUPPORTED_MIMES = new Set([
  'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
]);

function readAscii(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < end && i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
  return out;
}

export function sniffImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes.length >= 6) {
    const sig = readAscii(bytes, 0, 6);
    if (sig === 'GIF87a' || sig === 'GIF89a') return 'image/gif';
  }
  if (bytes.length >= 12) {
    if (readAscii(bytes, 0, 4) === 'RIFF' && readAscii(bytes, 8, 12) === 'WEBP') return 'image/webp';
    if (readAscii(bytes, 4, 8) === 'ftyp') {
      const brand = readAscii(bytes, 8, 12).toLowerCase();
      if (HEIC_BRANDS.has(brand)) return 'image/heic';
      if (AVIF_BRANDS.has(brand)) return 'image/avif';
    }
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) return 'image/bmp';
  return null;
}

export function isHeicLikeFile(file: File, sniffedMime?: string | null): boolean {
  const mime = (sniffedMime || file.type || '').toLowerCase();
  if (mime === 'image/heic' || mime === 'image/heif') return true;
  return /\.(heic|heif)$/i.test(file.name || '');
}

export function isBackendSupportedImageMime(mime: string | null | undefined): boolean {
  return Boolean(mime && BACKEND_SUPPORTED_MIMES.has(mime.toLowerCase()));
}

export function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      reject(new Error('FileReader no está disponible en este entorno.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.length > 0) resolve(reader.result);
      else reject(new Error('No se pudo convertir la imagen a Data URL.'));
    };
    reader.onerror = () => reject(reader.error || new Error('Error al leer la imagen.'));
    reader.onabort = () => reject(new Error('Lectura de imagen cancelada.'));
    reader.readAsDataURL(blob);
  });
}

export async function readFileBytes(file: File): Promise<Uint8Array | null> {
  if (typeof file.arrayBuffer === 'function') {
    try {
      const buf = await file.arrayBuffer();
      return new Uint8Array(buf);
    } catch { /* Fallback to FileReader below */ }
  }
  if (typeof FileReader === 'undefined') return null;
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => {
        resolve(reader.result instanceof ArrayBuffer ? new Uint8Array(reader.result) : null);
      };
      reader.onerror = () => resolve(null);
      reader.onabort = () => resolve(null);
      reader.readAsArrayBuffer(file);
    } catch {
      resolve(null);
    }
  });
}

export interface MaterializedLocalFile {
  file: File;
  sniffedMime: string | null;
  unreadable: boolean;
}

export async function materializeLocalFile(file: File): Promise<MaterializedLocalFile> {
  const bytes = await readFileBytes(file);
  if (!bytes || bytes.byteLength === 0) {
    return { file, sniffedMime: null, unreadable: true };
  }
  const sniffedMime = sniffImageMime(bytes);
  const rawType = file.type && file.type !== 'application/octet-stream' ? file.type : '';
  const effectiveMime = sniffedMime || rawType;
  const bufferCopy = bytes.slice().buffer as ArrayBuffer;
  const detached = new File([bufferCopy], file.name || 'image', {
    type: effectiveMime,
    lastModified: file.lastModified || Date.now(),
  });
  return { file: detached, sniffedMime, unreadable: false };
}

export function scheduleFileInputReset(input: HTMLInputElement | null, delayMs = 1000): void {
  if (!input) return;
  window.setTimeout(() => {
    try { input.value = ''; } catch { /* ignore detached inputs */ }
  }, delayMs);
}
