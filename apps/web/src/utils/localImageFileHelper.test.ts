import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  isBackendSupportedImageMime,
  isHeicLikeFile,
  materializeLocalFile,
  scheduleFileInputReset,
  sniffImageMime,
} from './localImageFileHelper.js';

function asciiBytes(str: string): Uint8Array {
  return new Uint8Array(Array.from(str, (ch) => ch.charCodeAt(0)));
}

describe('localImageFileHelper', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sniffs JPEG, PNG, WebP, GIF, HEIC, AVIF, BMP and returns null for unknown bytes', () => {
    expect(sniffImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe('image/png');
    expect(sniffImageMime(asciiBytes('GIF89a'))).toBe('image/gif');
    expect(sniffImageMime(asciiBytes('RIFF\x00\x00\x00\x00WEBP'))).toBe('image/webp');
    expect(sniffImageMime(asciiBytes('\x00\x00\x00\x18ftypheic'))).toBe('image/heic');
    expect(sniffImageMime(asciiBytes('\x00\x00\x00\x18ftypmif1'))).toBe('image/heic');
    expect(sniffImageMime(asciiBytes('\x00\x00\x00\x18ftypavif'))).toBe('image/avif');
    expect(sniffImageMime(new Uint8Array([0x42, 0x4d, 0x00, 0x00]))).toBe('image/bmp');
    expect(sniffImageMime(new Uint8Array([0x01, 0x02, 0x03]))).toBeNull();
  });

  it('detects HEIC files and backend-supported MIME types', () => {
    expect(isHeicLikeFile(new File(['x'], 'photo.HEIC', { type: '' }))).toBe(true);
    expect(isHeicLikeFile(new File(['x'], 'photo', { type: 'application/octet-stream' }), 'image/heic')).toBe(true);
    expect(isHeicLikeFile(new File(['x'], 'photo.jpg', { type: 'image/jpeg' }))).toBe(false);
    expect(isBackendSupportedImageMime('image/heic')).toBe(true);
    expect(isBackendSupportedImageMime('image/avif')).toBe(false);
  });

  it('detaches bytes and repairs empty or octet-stream MIME types', async () => {
    const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00])], 'camera', {
      type: 'application/octet-stream',
    });
    const res = await materializeLocalFile(jpeg);
    expect(res.unreadable).toBe(false);
    expect(res.sniffedMime).toBe('image/jpeg');
    expect(res.file.type).toBe('image/jpeg');
    expect(res.file).not.toBe(jpeg);
  });

  it('falls back to FileReader when arrayBuffer() rejects', async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const file = new File([pngBytes], 'shot.png', { type: '' });
    Object.defineProperty(file, 'arrayBuffer', {
      value: () => Promise.reject(new DOMException('Modified', 'NotReadableError')),
    });
    const res = await materializeLocalFile(file);
    expect(res.unreadable).toBe(false);
    expect(res.sniffedMime).toBe('image/png');
    expect(res.file.type).toBe('image/png');
  });

  it('marks 0-byte or completely unreadable files as unreadable', async () => {
    const empty = new File([], 'empty.jpg', { type: 'image/jpeg' });
    expect((await materializeLocalFile(empty)).unreadable).toBe(true);

    const unreadable = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'dead.jpg', { type: 'image/jpeg' });
    Object.defineProperty(unreadable, 'arrayBuffer', {
      value: () => Promise.reject(new Error('Permission denied')),
    });
    const origReader = globalThis.FileReader;
    globalThis.FileReader = class {
      onerror: (() => void) | null = null;
      readAsArrayBuffer() { setTimeout(() => this.onerror?.(), 0); }
    } as unknown as typeof FileReader;
    try {
      expect((await materializeLocalFile(unreadable)).unreadable).toBe(true);
    } finally {
      globalThis.FileReader = origReader;
    }
  });

  it('defers clearing file input value with scheduleFileInputReset', () => {
    vi.useFakeTimers();
    const input = { value: 'C:\\fakepath\\pic.jpg' } as HTMLInputElement;
    scheduleFileInputReset(input, 500);
    expect(input.value).toBe('C:\\fakepath\\pic.jpg');
    vi.advanceTimersByTime(500);
    expect(input.value).toBe('');
  });
});
