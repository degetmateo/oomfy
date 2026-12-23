import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ImageCropperModal } from './ImageCropperModal.js';
import { ImageCropService } from '../../utils/ImageCropService.js';
import { InterfaceModeProvider } from '../../interfaces/core/InterfaceModeContext.js';

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const HEIC_BYTES = new Uint8Array(Array.from('\x00\x00\x00\x18ftypheic', (c) => c.charCodeAt(0)));

function mockImageMetrics(img: HTMLImageElement, w = 800, h = 600) {
  Object.defineProperty(img, 'naturalWidth', { value: w, configurable: true });
  Object.defineProperty(img, 'naturalHeight', { value: h, configurable: true });
  img.getBoundingClientRect = () => ({ width: 400, height: 300, top: 0, left: 0, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) });
}

describe('ImageCropperModal resilient loading & native dialog', () => {
  const origBitmap = globalThis.createImageBitmap;
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  const origToDataURL = HTMLCanvasElement.prototype.toDataURL;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-crop');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  afterEach(() => {
    globalThis.createImageBitmap = origBitmap;
    HTMLCanvasElement.prototype.getContext = origGetContext;
    HTMLCanvasElement.prototype.toDataURL = origToDataURL;
  });

  it('renders native <dialog> without role/aria-modal and enables confirm on load', async () => {
    const file = new File([JPEG_BYTES], 'photo.jpg', { type: 'image/jpeg' });
    render(<ImageCropperModal file={file} isOpen={true} onClose={vi.fn()} onCrop={vi.fn()} title="Recortar foto" />);

    const dialog = document.querySelector('dialog[data-cropper-modal="true"]')!;
    expect(dialog).toBeInTheDocument();
    expect(dialog.getAttribute('role')).toBeNull();
    expect(dialog.getAttribute('aria-modal')).toBeNull();
    const titleEl = screen.getByRole('heading', { level: 1, name: 'Recortar foto' });
    expect(dialog.getAttribute('aria-labelledby')).toBe(titleEl.id);

    const img = (await screen.findByAltText('Para recortar')) as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('blob:mock-crop');
    mockImageMetrics(img);
    fireEvent.load(img);
    expect(screen.getByRole('button', { name: 'Confirmar recorte' })).toBeEnabled();
  });

  it('falls back from blob URL to data URL and then createImageBitmap on image errors', async () => {
    const file = new File([JPEG_BYTES], 'brave.jpg', { type: 'image/jpeg' });
    const closeSpy = vi.fn();
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({ width: 800, height: 600, close: closeSpy });
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({ drawImage: vi.fn() }) as unknown as typeof origGetContext;
    HTMLCanvasElement.prototype.toDataURL = vi.fn().mockReturnValue('data:image/jpeg;base64,RElTTUFB');

    render(<ImageCropperModal file={file} isOpen={true} onClose={vi.fn()} onCrop={vi.fn()} />);
    const img = (await screen.findByAltText('Para recortar')) as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('blob:mock-crop');

    fireEvent.error(img);
    await waitFor(() => expect(img.getAttribute('src')?.startsWith('data:image/jpeg')).toBe(true));

    fireEvent.error(img);
    await waitFor(() => expect(img.getAttribute('src')).toBe('data:image/jpeg;base64,RElTTUFB'));
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });

  it('hides <img> and offers "Usar sin recortar" for unpreviewable HEIC files', async () => {
    const onCrop = vi.fn();
    const heic = new File([HEIC_BYTES], 'iphone.heic', { type: 'image/heic' });
    globalThis.createImageBitmap = undefined as unknown as typeof createImageBitmap;

    render(<ImageCropperModal file={heic} isOpen={true} onClose={vi.fn()} onCrop={onCrop} />);
    const img = (await screen.findByAltText('Para recortar')) as HTMLImageElement;
    fireEvent.error(img);
    await waitFor(() => expect(img.getAttribute('src')?.startsWith('data:')).toBe(true));
    fireEvent.error(img);

    expect(await screen.findByText('Vista previa no disponible (HEIC/HEIF)')).toBeInTheDocument();
    expect(screen.queryByAltText('Para recortar')).toBeNull();
    const useOriginalBtns = screen.getAllByRole('button', { name: 'Usar sin recortar' });
    fireEvent.click(useOriginalBtns[0]);
    expect(onCrop).toHaveBeenCalledTimes(1);
    expect(onCrop.mock.calls[0][0].name).toBe('iphone.heic');
  });

  it('shows clear error for 0-byte unreadable file and allows clean cancel', async () => {
    const onClose = vi.fn();
    const empty = new File([], 'corrupt.jpg', { type: 'image/jpeg' });
    render(<ImageCropperModal file={empty} isOpen={true} onClose={onClose} onCrop={vi.fn()} />);

    expect(await screen.findByText('No se pudo leer el archivo')).toBeInTheDocument();
    expect(screen.queryByAltText('Para recortar')).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirmar recorte' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('exposes error banner with "Usar sin recortar" when cropFromRect fails', async () => {
    vi.spyOn(ImageCropService, 'cropFromRect').mockRejectedValue(new Error('Canvas bloqueado'));
    const onCrop = vi.fn();
    const file = new File([JPEG_BYTES], 'shield.jpg', { type: 'image/jpeg' });
    render(<ImageCropperModal file={file} isOpen={true} onClose={vi.fn()} onCrop={onCrop} />);

    const img = (await screen.findByAltText('Para recortar')) as HTMLImageElement;
    mockImageMetrics(img);
    fireEvent.load(img);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar recorte' }));

    expect(await screen.findByText('Canvas bloqueado')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Usar sin recortar' }));
    expect(onCrop).toHaveBeenCalledTimes(1);
  });

  it('renders dedicated desktop and mobile cropper surfaces based on InterfaceMode', () => {
    const file = new File([JPEG_BYTES], 'surface.jpg', { type: 'image/jpeg' });
    const { rerender } = render(
      <InterfaceModeProvider forcedMode="desktop">
        <ImageCropperModal file={file} isOpen={true} onClose={vi.fn()} onCrop={vi.fn()} />
      </InterfaceModeProvider>
    );
    const desktopDialog = document.querySelector('dialog[data-cropper-modal="true"]')!;
    expect(desktopDialog.getAttribute('data-cropper-surface')).toBe('desktop');
    expect(desktopDialog.classList.contains('oomfy-cropper-dialog--mobile')).toBe(false);

    rerender(
      <InterfaceModeProvider forcedMode="mobile">
        <ImageCropperModal file={file} isOpen={true} onClose={vi.fn()} onCrop={vi.fn()} />
      </InterfaceModeProvider>
    );
    const mobileDialog = document.querySelector('dialog[data-cropper-modal="true"]')!;
    expect(mobileDialog.getAttribute('data-cropper-surface')).toBe('mobile');
    expect(mobileDialog.classList.contains('oomfy-cropper-dialog--mobile')).toBe(true);
  });
});
