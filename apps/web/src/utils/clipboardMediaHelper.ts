import { materializeLocalFile } from './localImageFileHelper.js';

export const ALLOWED_COMPOSER_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/x-png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'image/avif',
  'image/bmp',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/x-png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
};

const DATA_IMAGE_RE = /^data:(image\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,([\s\S]+)$/i;
const IMAGE_PRIORITY = ['image/gif', 'image/png', 'image/webp', 'image/jpeg', 'image/jpg'];

export function normalizeMime(raw?: string | null): string {
  return (raw || '').split(';')[0].trim().toLowerCase();
}

export function normalizePastedImageFile(file: File, fallbackMime?: string | null): File {
  const rawMime = normalizeMime(file.type);
  const mime = rawMime && rawMime !== 'application/octet-stream' ? rawMime : normalizeMime(fallbackMime);
  const name = (file.name || '').trim();
  const hasExt = /\.[a-z0-9]{2,5}$/i.test(name);
  if (hasExt && file.type === mime) return file;
  const ext = MIME_TO_EXT[mime] || 'png';
  const safeName = name ? (hasExt ? name : `${name}.${ext}`) : `pasted-image.${ext}`;
  return new File([file], safeName, {
    type: mime || file.type,
    lastModified: file.lastModified || Date.now(),
  });
}

export function dataUrlToImageFile(dataUrl: string): File | null {
  const match = dataUrl.trim().match(DATA_IMAGE_RE);
  if (!match) return null;
  const mime = normalizeMime(match[1]);
  if (!ALLOWED_COMPOSER_IMAGE_MIMES.has(mime)) return null;
  try {
    const clean = match[2].replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const ext = MIME_TO_EXT[mime] || 'png';
    return new File([bytes], `pasted-image.${ext}`, { type: mime, lastModified: Date.now() });
  } catch {
    return null;
  }
}

export async function sniffUnknownClipboardFiles(files: File[]): Promise<{ valid: File[]; rejectedCount: number }> {
  const valid: File[] = [];
  let rejectedCount = 0;
  for (const f of files) {
    const res = await materializeLocalFile(f);
    const sniffed = normalizeMime(res.sniffedMime);
    if (!res.unreadable && sniffed && ALLOWED_COMPOSER_IMAGE_MIMES.has(sniffed)) {
      valid.push(normalizePastedImageFile(res.file, sniffed));
    } else {
      rejectedCount += 1;
    }
  }
  return { valid, rejectedCount };
}

export function isDataTransferCompletelyEmpty(dt: DataTransfer | null | undefined): boolean {
  if (!dt) return true;
  if ((dt.files?.length || 0) > 0 || (dt.items?.length || 0) > 0) return false;
  return !(dt.getData?.('text/plain') || '').trim()
    && !(dt.getData?.('text/html') || '').trim()
    && !(dt.getData?.('text/uri-list') || '').trim();
}

export interface AsyncClipboardMediaResult {
  files: File[];
  url: string | null;
  permissionDenied?: boolean;
  unsupported?: boolean;
}

async function readBlobAsText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Failed to read clipboard text'));
    reader.readAsText(blob);
  });
}

export async function readMediaFromAsyncClipboard(
  extractHtml: (html: string) => { file: File | null; url: string | null },
  isMediaUrl: (raw: string) => boolean
): Promise<AsyncClipboardMediaResult> {
  if (typeof navigator === 'undefined' || typeof navigator.clipboard?.read !== 'function') {
    return { files: [], url: null, unsupported: true };
  }
  let items: ClipboardItems;
  try {
    items = await navigator.clipboard.read();
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    return {
      files: [],
      url: null,
      permissionDenied: name === 'NotAllowedError' || name === 'SecurityError',
    };
  }
  const files: File[] = [];
  let htmlUrl: string | null = null;
  let plainUrl: string | null = null;

  for (const item of items) {
    const supported = item.types.filter((t) => ALLOWED_COMPOSER_IMAGE_MIMES.has(normalizeMime(t)));
    if (supported.length > 0) {
      supported.sort((a, b) => {
        const ia = IMAGE_PRIORITY.indexOf(normalizeMime(a));
        const ib = IMAGE_PRIORITY.indexOf(normalizeMime(b));
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });
      const pickedType = supported[0];
      const norm = normalizeMime(pickedType);
      const blob = await item.getType(pickedType);
      files.push(new File([blob], `pasted-image.${MIME_TO_EXT[norm] || 'png'}`, { type: norm, lastModified: Date.now() }));
      continue;
    }
    if (!htmlUrl && item.types.includes('text/html')) {
      const html = await readBlobAsText(await item.getType('text/html'));
      const extracted = extractHtml(html);
      if (extracted.file) files.push(extracted.file);
      else if (extracted.url) htmlUrl = extracted.url;
    }
    if (!plainUrl && item.types.includes('text/plain')) {
      const text = (await readBlobAsText(await item.getType('text/plain'))).trim();
      if (isMediaUrl(text)) plainUrl = text;
    }
  }
  return { files, url: files.length > 0 ? null : (htmlUrl || plainUrl) };
}
