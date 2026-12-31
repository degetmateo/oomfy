import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  normalizeMime,
  normalizePastedImageFile,
  dataUrlToImageFile,
  isDataTransferCompletelyEmpty,
  sniffUnknownClipboardFiles,
  readMediaFromAsyncClipboard,
} from './clipboardMediaHelper.js';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('clipboardMediaHelper', () => {
  const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

  afterEach(() => {
    vi.restoreAllMocks();
    if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
    else delete (navigator as { clipboard?: unknown }).clipboard;
  });

  it('normalizes MIME parameters and casing', () => {
    expect(normalizeMime('Image/PNG; charset=utf-8')).toBe('image/png');
    expect(normalizeMime(null)).toBe('');
  });

  it('preserves File with extension and matching mime, and normalizes extensionless/missing-mime files', () => {
    const valid = new File([PNG_BYTES], 'photo.png', { type: 'image/png' });
    expect(normalizePastedImageFile(valid, 'image/png')).toBe(valid);

    const noExt = new File([PNG_BYTES], 'content', { type: '' });
    const norm = normalizePastedImageFile(noExt, 'image/jpeg');
    expect(norm.name).toBe('content.jpg');
    expect(norm.type).toBe('image/jpeg');

    const unnamed = new File([PNG_BYTES], '', { type: 'image/webp' });
    expect(normalizePastedImageFile(unnamed).name).toBe('pasted-image.webp');
  });

  it('decodes valid data:image URLs and rejects unsupported MIME or invalid base64', () => {
    const file = dataUrlToImageFile(`data:image/png;base64,${PNG_BASE64}`);
    expect(file).not.toBeNull();
    expect(file?.type).toBe('image/png');
    expect(file?.name).toBe('pasted-image.png');

    expect(dataUrlToImageFile('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
    expect(dataUrlToImageFile('data:image/png;base64,!!!invalid!!!')).toBeNull();
  });

  it('detects completely empty DataTransfer accurately', () => {
    expect(isDataTransferCompletelyEmpty(null)).toBe(true);
    expect(isDataTransferCompletelyEmpty({ items: [], files: [], getData: () => '' } as unknown as DataTransfer)).toBe(true);
    expect(isDataTransferCompletelyEmpty({ items: [], files: [], getData: (t: string) => (t === 'text/plain' ? 'hola' : '') } as unknown as DataTransfer)).toBe(false);
    expect(isDataTransferCompletelyEmpty({ items: [], files: [new File(['x'], 'a.png')], getData: () => '' } as unknown as DataTransfer)).toBe(false);
  });

  it('sniffs unknown clipboard files by magic bytes', async () => {
    const pngNoExt = new File([PNG_BYTES], 'blob', { type: '' });
    const garbage = new File([new Uint8Array([1, 2, 3, 4])], 'blob2', { type: '' });
    const res = await sniffUnknownClipboardFiles([pngNoExt, garbage]);
    expect(res.valid).toHaveLength(1);
    expect(res.valid[0].type).toBe('image/png');
    expect(res.valid[0].name).toBe('blob.png');
    expect(res.rejectedCount).toBe(1);
  });

  it('handles async clipboard unsupported, permission denied, image priority, and html/text URLs', async () => {
    const extractHtml = (html: string) => {
      const m = html.match(/src="(https?:\/\/[^"]+)"/);
      return { file: null, url: m ? m[1] : null };
    };
    const isMediaUrl = (raw: string) => /^https?:\/\/\S+\.gif$/i.test(raw);

    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    expect(await readMediaFromAsyncClipboard(extractHtml, isMediaUrl)).toEqual({
      files: [], url: null, unsupported: true,
    });

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { read: vi.fn().mockRejectedValue(Object.assign(new Error('Denied'), { name: 'NotAllowedError' })) },
    });
    expect(await readMediaFromAsyncClipboard(extractHtml, isMediaUrl)).toEqual({
      files: [], url: null, permissionDenied: true,
    });

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        read: vi.fn().mockResolvedValue([
          {
            types: ['image/png', 'image/gif'],
            getType: async (t: string) => new Blob([PNG_BYTES], { type: t }),
          },
        ]),
      },
    });
    const imgRes = await readMediaFromAsyncClipboard(extractHtml, isMediaUrl);
    expect(imgRes.files).toHaveLength(1);
    expect(imgRes.files[0].type).toBe('image/gif');

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        read: vi.fn().mockResolvedValue([
          {
            types: ['text/html'],
            getType: async () => new Blob(['<img src="https://media1.tenor.com/a.gif">'], { type: 'text/html' }),
          },
        ]),
      },
    });
    const htmlRes = await readMediaFromAsyncClipboard(extractHtml, isMediaUrl);
    expect(htmlRes.url).toBe('https://media1.tenor.com/a.gif');
  });
});
