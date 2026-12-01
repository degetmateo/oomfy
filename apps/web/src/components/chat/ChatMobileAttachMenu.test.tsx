import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ChatInputBar } from './ChatInputBar.js';
import { ApiClient } from '../../services/api.js';

describe('ChatMobileAttachMenu & ChatInputBar mobile unification', () => {
  const createQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

  beforeEach(() => {
    vi.restoreAllMocks();
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('min-width: 640px') ? false : true,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as any;
  });

  const renderBar = () =>
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ChatInputBar replyingTo={null} onCancelReply={vi.fn()} onSendMessage={vi.fn()} onTyping={vi.fn()} />
      </QueryClientProvider>
    );

  it('opens unified mobile menu on "+" click with 3 tabs and inserts emoji into message', () => {
    renderBar();
    const plusBtn = screen.getByRole('button', { name: /Adjuntar emotes, GIFs o imágenes/i });
    expect(plusBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(plusBtn);
    expect(plusBtn).toHaveAttribute('aria-expanded', 'true');

    const emojisTab = screen.getByRole('tab', { name: /Emotes\/Emojis/i });
    const gifsTab = screen.getByRole('tab', { name: /GIFs/i });
    const imagesTab = screen.getByRole('tab', { name: /Imágenes/i });
    expect(emojisTab).toHaveAttribute('aria-selected', 'true');
    expect(gifsTab).toHaveAttribute('aria-selected', 'false');
    expect(imagesTab).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(screen.getByText('😀'));
    const textarea = screen.getByPlaceholderText('Escribe un mensaje...') as HTMLTextAreaElement;
    expect(textarea.value).toBe('😀');
  });

  it('supports keyboard tab navigation and Escape dismissal', () => {
    renderBar();
    const plusBtn = screen.getByRole('button', { name: /Adjuntar emotes, GIFs o imágenes/i });
    fireEvent.click(plusBtn);

    const emojisTab = screen.getByRole('tab', { name: /Emotes\/Emojis/i });
    const gifsTab = screen.getByRole('tab', { name: /GIFs/i });

    emojisTab.focus();
    fireEvent.keyDown(emojisTab, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(gifsTab);
    expect(gifsTab).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(gifsTab);
    expect(gifsTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(document.activeElement).toBe(plusBtn);
  });

  it('fetches GIFs only when GIFs tab is active, attaches GIF on select, and shows 1-GIF limit when reopened', async () => {
    const getSpy = vi.spyOn(ApiClient, 'get').mockImplementation(async (path: string) => {
      if (path.startsWith('/aux/gifs')) {
        return {
          success: true,
          data: [{ id: 'gif-1', title: 'Cat Dance', url: 'https://media.klipy.com/cat.gif', preview_url: 'https://media.klipy.com/cat-prev.gif' }],
        };
      }
      return { success: true, data: [] };
    });

    renderBar();
    fireEvent.click(screen.getByRole('button', { name: /Adjuntar emotes, GIFs o imágenes/i }));
    expect(getSpy.mock.calls.some(([p]) => String(p).startsWith('/aux/gifs'))).toBe(false);

    fireEvent.click(screen.getByRole('tab', { name: /GIFs/i }));
    await waitFor(() => expect(getSpy.mock.calls.some(([p]) => String(p).startsWith('/aux/gifs'))).toBe(true));

    const gifOption = await screen.findByRole('button', { name: /Seleccionar GIF: Cat Dance/i });
    fireEvent.click(gifOption);

    expect(screen.queryByRole('tablist')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Adjuntar emotes, GIFs o imágenes/i }));
    fireEvent.click(screen.getByRole('tab', { name: /GIFs/i }));
    expect(screen.getByText(/Ya adjuntaste 1 GIF/i)).toBeInTheDocument();
  });

  it('triggers hidden file input from Imágenes tab and attaches image files', () => {
    const { container } = renderBar();
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(fileInput, 'click').mockImplementation(() => {});

    fireEvent.click(screen.getByRole('button', { name: /Adjuntar emotes, GIFs o imágenes/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Imágenes/i }));
    fireEvent.click(screen.getByRole('button', { name: /Elegir imágenes/i }));
    expect(clickSpy).toHaveBeenCalledTimes(1);

    const gifFile = new File(['gif'], 'photo.gif', { type: 'image/gif' });
    fireEvent.change(fileInput, { target: { files: [gifFile] } });
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByAltText('photo.gif')).toBeInTheDocument();
  });
});
