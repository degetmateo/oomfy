import { describe, it, expect, vi, afterEach } from 'vitest';
import { ImageCropService } from './ImageCropService.js';

describe('ImageCropService', () => {
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  const origToBlob = HTMLCanvasElement.prototype.toBlob;
  const origToDataURL = HTMLCanvasElement.prototype.toDataURL;

  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = origGetContext;
    HTMLCanvasElement.prototype.toBlob = origToBlob;
    HTMLCanvasElement.prototype.toDataURL = origToDataURL;
    vi.restoreAllMocks();
  });

  it('calculates initial scale to cover the crop box', () => {
    expect(ImageCropService.calculateInitialScale(800, 400, 300, 300)).toBeCloseTo(0.75, 2);
    expect(ImageCropService.calculateInitialScale(300, 600, 300, 100)).toBe(1);
  });

  it('rejects cleanly when image or rendered dimensions are zero', async () => {
    const img = { naturalWidth: 0, naturalHeight: 0 } as HTMLImageElement;
    const file = new File([new Uint8Array([1, 2, 3])], 'zero.png', { type: 'image/png' });
    await expect(
      ImageCropService.cropFromRect(img, { width: 100, height: 100 }, { x: 0, y: 0, width: 50, height: 50 }, file)
    ).rejects.toThrow(/no está lista/i);
  });

  it('falls back to toDataURL when toBlob returns null and normalizes extension', async () => {
    const ctx = { imageSmoothingEnabled: false, imageSmoothingQuality: 'low', drawImage: vi.fn() };
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(ctx) as unknown as typeof origGetContext;
    HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback) => cb(null)) as unknown as typeof origToBlob;
    HTMLCanvasElement.prototype.toDataURL = vi.fn().mockReturnValue('data:image/jpeg;base64,/9j/4AAQ');

    const img = { naturalWidth: 400, naturalHeight: 300 } as HTMLImageElement;
    const file = new File([new Uint8Array([1, 2, 3])], 'photo.webp', { type: 'image/webp' });
    const cropped = await ImageCropService.cropFromRect(
      img,
      { width: 400, height: 300 },
      { x: 0, y: 0, width: 200, height: 200 },
      file
    );
    expect(cropped.type).toBe('image/jpeg');
    expect(cropped.name).toBe('photo.jpg');
    expect(cropped.size).toBeGreaterThan(0);
  });
});
