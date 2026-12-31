import {
  ALLOWED_COMPOSER_IMAGE_MIMES,
  dataUrlToImageFile,
  normalizeMime,
  normalizePastedImageFile,
} from './clipboardMediaHelper.js';

const DIRECT_GIF_URL_RE = /^https?:\/\/\S+\.(gif|webp|png|jpe?g|avif)([?#]\S*)?$/i;
const KNOWN_GIF_CDN_RE = /^https?:\/\/(media\d*\.tenor\.com|c\.tenor\.com|media\d*\.giphy\.com|i\.giphy\.com|(?:media\.|static\.)?klipy\.com)\/\S+$/i;
const ALLOWED_IMAGE_EXT_RE = /\.(gif|png|jpe?g|webp|heic|heif|avif|bmp)$/i;
const ANY_EXT_RE = /\.[a-z0-9]{1,8}$/i;

export function isAllowedComposerImageFile(file: File, fallbackMime?: string): boolean {
  const type = normalizeMime(file.type);
  if (ALLOWED_COMPOSER_IMAGE_MIMES.has(type)) return true;
  if (!type || type === 'application/octet-stream') {
    const fb = normalizeMime(fallbackMime);
    if (ALLOWED_COMPOSER_IMAGE_MIMES.has(fb)) return true;
    return ALLOWED_IMAGE_EXT_RE.test(file.name || '');
  }
  return false;
}

export function isUnknownMimeClipboardFile(file: File, fallbackMime?: string): boolean {
  const type = normalizeMime(file.type);
  const fb = normalizeMime(fallbackMime);
  const unknownType = (!type || type === 'application/octet-stream') && (!fb || fb === 'application/octet-stream');
  return unknownType && !ANY_EXT_RE.test((file.name || '').trim());
}

export function hasDraggableMediaPayload(dt: DataTransfer | null | undefined): boolean {
  if (!dt) return false;
  const types = Array.from(dt.types || []);
  if (types.includes('Files') || types.includes('text/uri-list')) return true;
  if (dt.files && dt.files.length > 0) return true;
  if (dt.items && Array.from(dt.items).some((item) => item.kind === 'file' || item.type === 'text/uri-list')) {
    return true;
  }
  return false;
}

export function isMediaUrl(raw: string): boolean {
  return Boolean(raw && (DIRECT_GIF_URL_RE.test(raw) || KNOWN_GIF_CDN_RE.test(raw)));
}

export function extractImageFromHtml(html: string): { file: File | null; url: string | null } {
  const dataMatch = html.match(/<img[^>]+src=["'](data:image\/[^"']+)["']/i);
  if (dataMatch?.[1]) return { file: dataUrlToImageFile(dataMatch[1]), url: null };
  const imgMatch = html.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
  if (imgMatch?.[1]) return { file: null, url: imgMatch[1].replace(/&amp;/g, '&') };
  return { file: null, url: null };
}

function classifyClipboardFile(
  file: File,
  fallbackMime: string | undefined,
  files: File[],
  unknownFiles: File[]
): boolean {
  if (isAllowedComposerImageFile(file, fallbackMime)) {
    files.push(normalizePastedImageFile(file, fallbackMime));
    return true;
  }
  if (isUnknownMimeClipboardFile(file, fallbackMime)) {
    unknownFiles.push(file);
    return true;
  }
  return false;
}

export function extractMediaFromDataTransfer(
  dt: DataTransfer | null | undefined
): { files: File[]; unknownFiles: File[]; url: string | null; rejectedCount: number } {
  if (!dt) return { files: [], unknownFiles: [], url: null, rejectedCount: 0 };
  const files: File[] = [];
  const unknownFiles: File[] = [];
  let rejectedCount = 0;
  let extractedAnyFromItems = false;

  if (dt.items) {
    for (const item of Array.from(dt.items)) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) {
          extractedAnyFromItems = true;
          if (!classifyClipboardFile(file, item.type, files, unknownFiles)) rejectedCount += 1;
        }
      }
    }
  }

  if (!extractedAnyFromItems && dt.files) {
    for (const f of Array.from(dt.files)) {
      if (!classifyClipboardFile(f, undefined, files, unknownFiles)) rejectedCount += 1;
    }
  }

  if (files.length > 0 || unknownFiles.length > 0 || rejectedCount > 0) {
    return { files, unknownFiles, url: null, rejectedCount };
  }

  const html = dt.getData?.('text/html') || '';
  const htmlImg = extractImageFromHtml(html);
  if (htmlImg.file) return { files: [htmlImg.file], unknownFiles: [], url: null, rejectedCount: 0 };
  if (htmlImg.url) return { files: [], unknownFiles: [], url: htmlImg.url, rejectedCount: 0 };

  const uriList = (dt.getData?.('text/uri-list') || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('#'));
  if (uriList && isMediaUrl(uriList)) {
    return { files: [], unknownFiles: [], url: uriList, rejectedCount: 0 };
  }

  const text = (dt.getData?.('text/plain') || '').trim();
  if (isMediaUrl(text)) {
    return { files: [], unknownFiles: [], url: text, rejectedCount: 0 };
  }
  return { files: [], unknownFiles: [], url: null, rejectedCount: 0 };
}

export function syncTextareaHeight(el: HTMLTextAreaElement | null, maxHeightPx = 320): void {
  if (!el) return;
  el.style.height = 'auto';
  if (el.value && el.scrollHeight > 0) {
    const nextHeight = Math.min(el.scrollHeight, maxHeightPx);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxHeightPx ? 'auto' : 'hidden';
  } else {
    el.style.overflowY = 'hidden';
  }
}

