import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { FixedFrameImageCropperModal } from './FixedFrameImageCropperModal.js';
import { ImageCropService } from '../../utils/ImageCropService.js';
import { InterfaceModeProvider } from '../../interfaces/core/InterfaceModeContext.js';

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

function mockLoadedImage(img: HTMLImageElement, w = 1200, h = 600) {
  Object.defineProperty(img, 'naturalWidth', { value: w, configurable: true });
  Object.defineProperty(img, 'naturalHeight', { value: h, configurable: true });
  fireEvent.load(img);
}

function firePointer(el: Element, type: string, init: Record<string, unknown>) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  for (const [k, v] of Object.entries(init)) {
    if (!(k in event)) Object.defineProperty(event, k, { value: v, configurable: true });
  }
  fireEvent(el, event);
}

describe('FixedFrameImageCropperModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fixed-crop');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  it('pans the background image inside a fixed 1:1 frame and crops exact aspect ratio', async () => {
    const outFile = new File([JPEG_BYTES], 'cropped.jpg', { type: 'image/jpeg' });
    const cropSpy = vi.spyOn(ImageCropService, 'cropFromNaturalRect').mockResolvedValue(outFile);
    const onCrop = vi.fn();
    const file = new File([JPEG_BYTES], 'photo.jpg', { type: 'image/jpeg' });

    render(
      <FixedFrameImageCropperModal
        file={file}
        isOpen={true}
        aspectRatio={1}
        aspectLabel="1:1"
        maxOutputWidth={800}
        maxOutputHeight={800}
        title="Recortar avatar"
        onCrop={onCrop}
        onClose={vi.fn()}
      />
    );

    const dialog = document.querySelector('dialog[data-cropper-mode="fixed-frame"]')!;
    expect(dialog).toBeInTheDocument();

    const img = (await screen.findByAltText('Para recortar')) as HTMLImageElement;
    expect(screen.getByText('1:1')).toBeInTheDocument();
    mockLoadedImage(img, 1200, 600);
    const stage = screen.getByRole('application');
    const frame = document.querySelector('[data-crop-frame="fixed"]') as HTMLElement;
    const initialFrameStyle = frame.getAttribute('style');

    // Drag image right: image transform changes, fixed crop frame stays identical
    firePointer(stage, 'pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 200, clientY: 200 });
    firePointer(stage, 'pointermove', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 240, clientY: 200 });
    firePointer(stage, 'pointerup', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 240, clientY: 200 });
    expect(img.style.transform).toContain('translate3d(40px, 0px, 0)');
    expect(frame.getAttribute('style')).toBe(initialFrameStyle);

    // Keyboard arrow pans image, zoom slider zooms in, reset restores defaults
    fireEvent.keyDown(stage, { key: 'ArrowLeft' });
    expect(img.style.transform).toContain('translate3d(28px, 0px, 0)');
    fireEvent.change(screen.getByRole('slider', { name: 'Zoom' }), { target: { value: '2' } });
    expect(screen.getByText('200%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Restablecer encuadre' }));
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(img.style.transform).toContain('translate3d(0px, 0px, 0)');

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar recorte' }));
    await waitFor(() => expect(cropSpy).toHaveBeenCalledTimes(1));
    const [, , outputSize] = cropSpy.mock.calls[0];
    expect(outputSize.width).toBe(outputSize.height);
    expect(onCrop).toHaveBeenCalledWith(outFile);
  });

  it('switches between desktop and mobile surfaces based on InterfaceMode', () => {
    const file = new File([JPEG_BYTES], 'banner.jpg', { type: 'image/jpeg' });
    const { rerender } = render(
      <InterfaceModeProvider forcedMode="desktop">
        <FixedFrameImageCropperModal file={file} isOpen aspectRatio={3} aspectLabel="3:1" maxOutputWidth={1500} maxOutputHeight={500} onCrop={vi.fn()} onClose={vi.fn()} />
      </InterfaceModeProvider>
    );
    expect(document.querySelector('dialog[data-cropper-surface="desktop"]')).toBeInTheDocument();

    rerender(
      <InterfaceModeProvider forcedMode="mobile">
        <FixedFrameImageCropperModal file={file} isOpen aspectRatio={3} aspectLabel="3:1" maxOutputWidth={1500} maxOutputHeight={500} onCrop={vi.fn()} onClose={vi.fn()} />
      </InterfaceModeProvider>
    );
    expect(document.querySelector('dialog[data-cropper-surface="mobile"]')).toBeInTheDocument();
  });

  it('supports mouse wheel zoom in desktop mode and disables it in mobile mode', async () => {
    const file = new File([JPEG_BYTES], 'wheel.jpg', { type: 'image/jpeg' });
    const { unmount } = render(
      <InterfaceModeProvider forcedMode="desktop">
        <FixedFrameImageCropperModal file={file} isOpen aspectRatio={1} aspectLabel="1:1" maxOutputWidth={800} maxOutputHeight={800} onCrop={vi.fn()} onClose={vi.fn()} />
      </InterfaceModeProvider>
    );

    const img = (await screen.findByAltText('Para recortar')) as HTMLImageElement;
    mockLoadedImage(img, 1200, 600);
    const stage = screen.getByRole('application');
    const slider = screen.getByRole('slider', { name: 'Zoom' }) as HTMLInputElement;
    expect(Number(slider.value)).toBe(1);

    const zoomInEvent = new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true });
    stage.dispatchEvent(zoomInEvent);
    expect(zoomInEvent.defaultPrevented).toBe(true);
    await waitFor(() => expect(Number(slider.value)).toBeGreaterThan(1));

    const zoomOutEvent = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
    stage.dispatchEvent(zoomOutEvent);
    expect(zoomOutEvent.defaultPrevented).toBe(true);
    await waitFor(() => expect(Number(slider.value)).toBeCloseTo(1, 3));

    unmount();

    render(
      <InterfaceModeProvider forcedMode="mobile">
        <FixedFrameImageCropperModal file={file} isOpen aspectRatio={1} aspectLabel="1:1" maxOutputWidth={800} maxOutputHeight={800} onCrop={vi.fn()} onClose={vi.fn()} />
      </InterfaceModeProvider>
    );
    const mobileImg = (await screen.findByAltText('Para recortar')) as HTMLImageElement;
    mockLoadedImage(mobileImg, 1200, 600);
    const mobileStage = screen.getByRole('application');
    const mobileSlider = screen.getByRole('slider', { name: 'Zoom' }) as HTMLInputElement;
    const mobileWheel = new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true });
    mobileStage.dispatchEvent(mobileWheel);
    expect(mobileWheel.defaultPrevented).toBe(false);
    expect(Number(mobileSlider.value)).toBe(1);
  });
});
