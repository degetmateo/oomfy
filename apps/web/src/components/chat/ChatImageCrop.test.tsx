import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InterfaceModeProvider } from '../../interfaces/core/InterfaceModeContext.js';
import { ChatInputBar, OutgoingChatPayload } from './ChatInputBar.js';
import { MobileChatComposer } from './mobile/MobileChatComposer.js';
import { ImageCropService } from '../../utils/ImageCropService.js';

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

function mockImageMetrics(img: HTMLImageElement) {
  Object.defineProperty(img, 'naturalWidth', { value: 800, configurable: true });
  Object.defineProperty(img, 'naturalHeight', { value: 600, configurable: true });
  img.getBoundingClientRect = () => ({ width: 400, height: 300, top: 0, left: 0, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) });
}

function renderComposer(mode: 'desktop' | 'mobile', onSendMessage: (p: OutgoingChatPayload) => void) {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <InterfaceModeProvider forcedMode={mode}>
        {mode === 'desktop' ? (
          <ChatInputBar replyingTo={null} onCancelReply={vi.fn()} onSendMessage={onSendMessage} onTyping={vi.fn()} />
        ) : (
          <MobileChatComposer replyingTo={null} isKeyboardOpen={false} onCancelReply={vi.fn()} onSendMessage={onSendMessage} onTyping={vi.fn()} />
        )}
      </InterfaceModeProvider>
    </QueryClientProvider>
  );
}

describe('Chat preview click-to-crop', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-preview');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  it.each(['desktop', 'mobile'] as const)('crops only the selected image on %s and preserves order on send', async (mode) => {
    const cropped = new File([JPEG_BYTES], 'foto2-cropped.png', { type: 'image/png' });
    vi.spyOn(ImageCropService, 'cropFromRect').mockResolvedValue(cropped);
    const onSend = vi.fn();
    const { container } = renderComposer(mode, onSend);

    const file1 = new File([JPEG_BYTES], 'foto1.jpg', { type: 'image/jpeg' });
    const file2 = new File([JPEG_BYTES], 'foto2.png', { type: 'image/png' });
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file1, file2] } });

    expect(document.querySelector('dialog[data-cropper-modal="true"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Recortar foto2.png' }));

    const dialog = document.querySelector('dialog[data-cropper-modal="true"]')!;
    expect(dialog).toBeInTheDocument();
    expect(dialog.getAttribute('data-cropper-surface')).toBe(mode);

    const img = (await screen.findByAltText('Para recortar')) as HTMLImageElement;
    mockImageMetrics(img);
    fireEvent.load(img);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar recorte' }));

    await waitFor(() => expect(document.querySelector('dialog[data-cropper-modal="true"]')).toBeNull());
    expect(screen.getByRole('button', { name: 'Recortar foto2-cropped.png' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /enviar mensaje/i }));
    expect(onSend).toHaveBeenCalledTimes(1);
    const sent = onSend.mock.calls[0][0] as OutgoingChatPayload;
    expect(sent.files.map((f) => f.name)).toEqual(['foto1.jpg', 'foto2-cropped.png']);
  });

  it('does not open cropper when clicking remove or for GIF attachments', () => {
    const { container } = renderComposer('desktop', vi.fn());
    const jpg = new File([JPEG_BYTES], 'foto.jpg', { type: 'image/jpeg' });
    const gif = new File(['gif'], 'anim.gif', { type: 'image/gif' });
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [jpg, gif] } });

    expect(screen.getByRole('button', { name: 'Recortar foto.jpg' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Recortar anim.gif' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Quitar foto.jpg' }));
    expect(document.querySelector('dialog[data-cropper-modal="true"]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Recortar foto.jpg' })).toBeNull();
    expect(screen.getByAltText('anim.gif')).toBeInTheDocument();
  });
});
