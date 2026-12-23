import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useChatImageCrop, isEditableImageFile } from './useChatImageCrop.js';

const pngFile = () => new File(['png'], 'img.png', { type: 'image/png' });
const jpgFile = () => new File(['jpg'], 'foto.jpg', { type: 'image/jpeg' });
const webpFile = () => new File(['webp'], 'pic.webp', { type: 'image/webp' });
const gifMimeFile = () => new File(['gif'], 'anim.gif', { type: 'image/gif' });
const gifExtFile = () => new File(['gif'], 'MOV.GIF', { type: 'image/png' });

describe('isEditableImageFile', () => {
  it('returns true for PNG, JPG, and WEBP', () => {
    expect(isEditableImageFile(pngFile())).toBe(true);
    expect(isEditableImageFile(jpgFile())).toBe(true);
    expect(isEditableImageFile(webpFile())).toBe(true);
  });

  it('returns false for GIF by MIME type or .gif extension', () => {
    expect(isEditableImageFile(gifMimeFile())).toBe(false);
    expect(isEditableImageFile(gifExtFile())).toBe(false);
  });
});

describe('useChatImageCrop', () => {
  it('opens cropper for PNG and ignores GIF files', () => {
    const files = [pngFile(), gifMimeFile(), gifExtFile()];
    const replaceFile = vi.fn();
    const { result } = renderHook(() => useChatImageCrop(files, replaceFile));

    act(() => result.current.openCropper(1));
    expect(result.current.isOpen).toBe(false);

    act(() => result.current.openCropper(2));
    expect(result.current.isOpen).toBe(false);

    act(() => result.current.openCropper(0));
    expect(result.current.isOpen).toBe(true);
    expect(result.current.editingFile).toBe(files[0]);
  });

  it('replaces the edited file and closes on confirmCrop', () => {
    const files = [pngFile()];
    const cropped = new File(['out'], 'cropped.png', { type: 'image/png' });
    const replaceFile = vi.fn();
    const { result } = renderHook(() => useChatImageCrop(files, replaceFile));

    act(() => result.current.openCropper(0));
    act(() => result.current.confirmCrop(cropped));

    expect(replaceFile).toHaveBeenCalledWith(0, cropped);
    expect(result.current.isOpen).toBe(false);
  });

  it('closes without replacing on closeCropper and resets if file is removed', () => {
    const files = [pngFile()];
    const replaceFile = vi.fn();
    const { result, rerender } = renderHook(
      ({ list }) => useChatImageCrop(list, replaceFile),
      { initialProps: { list: files } }
    );

    act(() => result.current.openCropper(0));
    act(() => result.current.closeCropper());
    expect(result.current.isOpen).toBe(false);
    expect(replaceFile).not.toHaveBeenCalled();

    act(() => result.current.openCropper(0));
    expect(result.current.isOpen).toBe(true);
    rerender({ list: [] });
    expect(result.current.isOpen).toBe(false);
  });
});
