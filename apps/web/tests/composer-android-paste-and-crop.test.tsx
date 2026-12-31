import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InterfaceModeProvider } from '../src/interfaces/core/InterfaceModeContext.js';
import { PublicationCreator } from '../src/components/publication/PublicationCreator.js';
import { CreatePostModal } from '../src/components/publication/CreatePostModal.js';
import { ReplyComposer } from '../src/components/publication/ReplyComposer.js';
import { ChatInputBar, OutgoingChatPayload } from '../src/components/chat/ChatInputBar.js';
import { MobileChatComposer } from '../src/components/chat/mobile/MobileChatComposer.js';
import { ImageCropService } from '../src/utils/ImageCropService.js';
import { ApiClient } from '../src/services/api.js';
import { useAuthStore } from '../src/stores/authStore.js';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function mockImageMetrics(img: HTMLImageElement) {
  Object.defineProperty(img, 'naturalWidth', { value: 640, configurable: true });
  Object.defineProperty(img, 'naturalHeight', { value: 480, configurable: true });
  img.getBoundingClientRect = () => ({
    width: 320, height: 240, top: 0, left: 0, right: 320, bottom: 240, x: 0, y: 0, toJSON: () => ({}),
  });
}

function wrap(ui: React.ReactElement, mode: 'desktop' | 'mobile' = 'desktop') {
  return render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <InterfaceModeProvider forcedMode={mode}>{ui}</InterfaceModeProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

async function confirmCropModal(expectedSurface?: 'desktop' | 'mobile') {
  const dialog = document.querySelector('dialog[data-cropper-modal="true"]') as HTMLElement | null;
  expect(dialog).toBeInTheDocument();
  if (expectedSurface) expect(dialog?.getAttribute('data-cropper-surface')).toBe(expectedSurface);
  const img = (await screen.findByAltText('Para recortar')) as HTMLImageElement;
  mockImageMetrics(img);
  fireEvent.load(img);
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar recorte' }));
  await waitFor(() => expect(document.querySelector('dialog[data-cropper-modal="true"]')).toBeNull());
}

describe('Android Paste & Universal Click-to-Crop in Composers', () => {
  const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-preview');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u1', username: 'tester', name: 'Tester', role: 'member' } as never,
    });
  });

  afterEach(() => {
    if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
    else delete (navigator as { clipboard?: unknown }).clipboard;
  });

  it('handles Android paste edge cases: null getAsFile fallback, empty file.type, magic bytes, data URL, media1.tenor.com, and dedupe', async () => {
    const fallbackPng = new File([PNG_BYTES], 'image', { type: '' });
    const dtNullItem = {
      items: [{ kind: 'file', type: '', getAsFile: () => null }],
      files: [fallbackPng],
      getData: () => '',
    };

    const mobileView = wrap(
      <MobileChatComposer replyingTo={null} isKeyboardOpen={false} onCancelReply={vi.fn()} onSendMessage={vi.fn()} onTyping={vi.fn()} />,
      'mobile'
    );
    const input = mobileView.getByPlaceholderText('Escribe un mensaje...');
    fireEvent.paste(input, { clipboardData: dtNullItem });
    await waitFor(() => expect(mobileView.getByAltText('image.png')).toBeInTheDocument());

    // Extensionless file with item.type provided normalizes synchronously
    const typedNoExt = new File([PNG_BYTES], 'content', { type: '' });
    const dtItemType = {
      items: [{ kind: 'file', type: 'image/png', getAsFile: () => typedNoExt }],
      files: [],
      getData: () => '',
    };
    fireEvent.paste(input, { clipboardData: dtItemType });
    expect(mobileView.getByAltText('content.png')).toBeInTheDocument();

    // data:image/... HTML paste decodes to a croppable File
    const dtDataHtml = {
      items: [],
      files: [],
      getData: (t: string) => (t === 'text/html' ? `<img src="data:image/png;base64,${PNG_BASE64}">` : ''),
    };
    fireEvent.paste(input, { clipboardData: dtDataHtml });
    expect(mobileView.getByAltText('pasted-image.png')).toBeInTheDocument();

    // Immediate beforeinput within 80ms does not duplicate the pasted file
    const beforeEvt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(beforeEvt, 'dataTransfer', { value: dtDataHtml });
    fireEvent(input, beforeEvt);
    expect(mobileView.getAllByAltText('pasted-image.png')).toHaveLength(1);

    // Gboard media1.tenor.com GIF URL attaches
    const dtTenor = {
      items: [],
      files: [],
      getData: (t: string) => (t === 'text/plain' ? 'https://media1.tenor.com/m/abc/wave.gif' : ''),
    };
    fireEvent.paste(input, { clipboardData: dtTenor });
    expect(mobileView.container.querySelector('img[src="https://media1.tenor.com/m/abc/wave.gif"]')).toBeInTheDocument();

    // MobileChatComposer displays drop feedback when exceeding max 4 attachments
    const pdfDt = {
      items: [{ kind: 'file', type: 'application/pdf', getAsFile: () => new File(['%PDF'], 'doc.pdf', { type: 'application/pdf' }) }],
      files: [],
      getData: () => '',
    };
    fireEvent.paste(input, { clipboardData: pdfDt });
    expect(mobileView.getByRole('status')).toHaveTextContent(/Solo se permiten imágenes y GIFs/i);
  });

  it('falls back to navigator.clipboard.read() on empty paste/beforeinput and skips it for plain text paste', async () => {
    const readMock = vi.fn().mockResolvedValue([
      {
        types: ['image/png'],
        getType: async () => new Blob([PNG_BYTES], { type: 'image/png' }),
      },
    ]);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { read: readMock } });

    const view = wrap(
      <MobileChatComposer replyingTo={null} isKeyboardOpen={false} onCancelReply={vi.fn()} onSendMessage={vi.fn()} onTyping={vi.fn()} />,
      'mobile'
    );
    const input = view.getByPlaceholderText('Escribe un mensaje...');

    // Plain-text paste must NOT invoke navigator.clipboard.read()
    fireEvent.paste(input, {
      clipboardData: { items: [], files: [], getData: (t: string) => (t === 'text/plain' ? 'hola' : '') },
    });
    expect(readMock).not.toHaveBeenCalled();

    // Empty clipboardData paste invokes Async Clipboard API fallback
    fireEvent.paste(input, { clipboardData: { items: [], files: [], getData: () => '' } });
    await waitFor(() => expect(view.getByAltText('pasted-image.png')).toBeInTheDocument());
    expect(readMock).toHaveBeenCalledTimes(1);

    // Also works via the 1-tap "Pegar del portapapeles" button in MobileChatComposer's image tab
    fireEvent.click(view.getByRole('button', { name: /Adjuntar emotes, GIFs o imágenes/i }));
    fireEvent.click(view.getByRole('tab', { name: 'Imágenes' }));
    fireEvent.click(view.getByRole('button', { name: 'Pegar del portapapeles' }));
    await waitFor(() => expect(view.getAllByAltText('pasted-image.png')).toHaveLength(2));
    expect(readMock).toHaveBeenCalledTimes(2);
  });

  it('supports click-to-crop on pasted & uploaded images in PublicationCreator (single + thread) while preserving order, warnings, and skipping GIFs', async () => {
    const cropped1 = new File([PNG_BYTES], 'foto1-cropped.png', { type: 'image/png' });
    vi.spyOn(ImageCropService, 'cropFromRect').mockResolvedValueOnce(cropped1);
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true, data: { id: 'p-1' } });

    const { container } = wrap(<PublicationCreator />, 'desktop');
    const textarea = screen.getByPlaceholderText('¿Qué estás pensando?');

    const file1 = new File([PNG_BYTES], 'foto1.png', { type: 'image/png' });
    const file2 = new File([PNG_BYTES], 'foto2.png', { type: 'image/png' });
    const gif = new File(['GIF89a'], 'clip.gif', { type: 'image/gif' });
    fireEvent.paste(textarea, {
      clipboardData: {
        items: [file1, file2, gif].map((f) => ({ kind: 'file', type: f.type, getAsFile: () => f })),
        files: [file1, file2, gif],
        getData: () => '',
      },
    });

    // GIF preview is not croppable
    expect(screen.queryByRole('button', { name: 'Recortar clip.gif' })).toBeNull();

    // Flag foto1 as Spoiler before cropping it
    fireEvent.click(screen.getByRole('button', { name: /Marcar advertencia de contenido: foto1\.png/i }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Spoiler' }));

    // Click preview of pasted image to open cropper and confirm
    fireEvent.click(screen.getByRole('button', { name: 'Recortar foto1.png' }));
    await confirmCropModal('desktop');

    expect(screen.getByRole('button', { name: 'Recortar foto1-cropped.png' })).toBeInTheDocument();
    expect(screen.getByText('Spoiler')).toBeInTheDocument();

    fireEvent.submit(container.querySelector('form')!);
    await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(1));
    const fd = postSpy.mock.calls[0][1] as FormData;
    expect((fd.getAll('images') as File[]).map((f) => f.name)).toEqual(['foto1-cropped.png', 'foto2.png', 'clip.gif']);
    expect(fd.get('image_warnings')).toBe(JSON.stringify(['spoiler', null, null]));
  });

  it('supports click-to-crop in ReplyComposer and ChatInputBar on pasted images and preserves crop on submit', async () => {
    const croppedReply = new File([PNG_BYTES], 'reply-cropped.png', { type: 'image/png' });
    const croppedChat = new File([PNG_BYTES], 'chat-cropped.png', { type: 'image/png' });
    vi.spyOn(ImageCropService, 'cropFromRect')
      .mockResolvedValueOnce(croppedReply)
      .mockResolvedValueOnce(croppedChat);

    const onReplySubmit = vi.fn();
    const replyView = wrap(<ReplyComposer targetId="p-1" onSubmit={onReplySubmit} isSubmitting={false} />, 'mobile');
    const pastedReply = new File([PNG_BYTES], 'reply.png', { type: 'image/png' });
    fireEvent.paste(replyView.getByPlaceholderText('Publicar tu respuesta...'), {
      clipboardData: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => pastedReply }], files: [pastedReply], getData: () => '' },
    });
    fireEvent.click(replyView.getByRole('button', { name: 'Recortar reply.png' }));
    await confirmCropModal('mobile');
    fireEvent.click(replyView.getByRole('button', { name: 'Responder' }));
    expect(onReplySubmit).toHaveBeenCalledTimes(1);
    const replyFd = onReplySubmit.mock.calls[0][0] as FormData;
    expect((replyFd.getAll('images') as File[]).map((f) => f.name)).toEqual(['reply-cropped.png']);
    replyView.unmount();

    const onSend = vi.fn();
    const chatView = wrap(<ChatInputBar replyingTo={null} onCancelReply={vi.fn()} onSendMessage={onSend} onTyping={vi.fn()} />, 'desktop');
    fireEvent.paste(chatView.getByPlaceholderText('Escribe un mensaje...'), {
      clipboardData: {
        items: [],
        files: [],
        getData: (t: string) => (t === 'text/html' ? `<img src="data:image/png;base64,${PNG_BASE64}">` : ''),
      },
    });
    fireEvent.click(chatView.getByRole('button', { name: 'Recortar pasted-image.png' }));
    await confirmCropModal('desktop');
    fireEvent.click(chatView.getByRole('button', { name: /enviar mensaje/i }));
    expect(onSend).toHaveBeenCalledTimes(1);
    expect((onSend.mock.calls[0][0] as OutgoingChatPayload).files.map((f) => f.name)).toEqual(['chat-cropped.png']);
  });

  it('pastes onto an inactive thread draft and crops per draft; Escape closes only the cropper inside CreatePostModal', async () => {
    const onCloseModal = vi.fn();
    const { container } = wrap(<CreatePostModal isOpen onClose={onCloseModal} />, 'desktop');

    fireEvent.click(screen.getByRole('button', { name: 'Añadir publicación al hilo' }));
    const draft1Input = screen.getByLabelText('Publicación 1 de 2');
    const draft2Input = screen.getByLabelText('Publicación 2 de 2');
    const file1 = new File([PNG_BYTES], 'hilo1.png', { type: 'image/png' });
    const file2 = new File([PNG_BYTES], 'hilo2.png', { type: 'image/png' });

    fireEvent.paste(draft1Input, {
      clipboardData: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => file1 }], files: [file1], getData: () => '' },
    });
    fireEvent.paste(draft2Input, {
      clipboardData: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => file2 }], files: [file2], getData: () => '' },
    });

    expect(screen.getByRole('button', { name: 'Recortar hilo1.png' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recortar hilo2.png' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Recortar hilo1.png' }));
    const dialog = document.querySelector('dialog[data-cropper-modal="true"]') as HTMLDialogElement;
    expect(dialog).toBeInTheDocument();

    // While cropper dialog is open, Escape on window does NOT close CreatePostModal
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCloseModal).not.toHaveBeenCalled();

    // Native dialog cancel closes ONLY the cropper, CreatePostModal remains open
    fireEvent(dialog, new Event('cancel', { bubbles: false, cancelable: true }));
    await waitFor(() => expect(document.querySelector('dialog[data-cropper-modal="true"]')).toBeNull());
    expect(onCloseModal).not.toHaveBeenCalled();
    expect(container.querySelector('[role="dialog"]')).toBeInTheDocument();
  });
});
