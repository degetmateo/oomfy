import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MediaGrid } from './MediaGrid.js';

describe('MediaGrid censorship and GIF playback controls', () => {
  it('renders spoiler/sensitive blurred overlay with Mostrar toggle and suppresses zoom while hidden', () => {
    render(
      <MediaGrid
        images={[
          { url: 'https://cdn.example.com/secret.png', source: 'imgbb', index: 0, warning: 'spoiler' },
        ]}
      />
    );

    expect(screen.getByText('Spoiler')).toBeInTheDocument();
    const img = screen.getByAltText('Adjunto de publicación');
    expect(img.className).toContain('blur-2xl');

    // Clicking blurred media does NOT open the zoom modal
    fireEvent.click(img);
    expect(screen.queryByRole('dialog', { name: 'Visor de imagen ampliada' })).not.toBeInTheDocument();

    // Clicking Mostrar reveals the crisp image and offers Ocultar
    fireEvent.click(screen.getByRole('button', { name: /Mostrar/i }));
    expect(screen.queryByText('Spoiler')).not.toBeInTheDocument();
    expect(screen.getByAltText('Adjunto de publicación').className).not.toContain('blur-2xl');
    expect(screen.getByRole('button', { name: /Ocultar imagen censurada/i })).toBeInTheDocument();

    // Re-hiding brings back the warning overlay
    fireEvent.click(screen.getByRole('button', { name: /Ocultar imagen censurada/i }));
    expect(screen.getByText('Spoiler')).toBeInTheDocument();
  });

  it('shows compact icon-only Pause/Resume button at bottom-left of GIFs and toggles state', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    render(
      <MediaGrid
        images={[
          { url: 'https://cdn.example.com/dance.gif', source: 'tenor', index: 0, is_gif: true },
        ]}
      />
    );

    const pauseBtn = screen.getByRole('button', { name: 'Pausar GIF' });
    expect(pauseBtn).toHaveAttribute('aria-pressed', 'false');
    expect(pauseBtn.className).toContain('bottom-2');
    expect(pauseBtn.className).toContain('left-2');
    expect(pauseBtn.textContent).toBe('');

    fireEvent.click(pauseBtn);
    const resumeBtn = screen.getByRole('button', { name: 'Reanudar GIF' });
    expect(resumeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(resumeBtn.textContent).toBe('');
    expect(screen.getByText('GIF pausado')).toBeInTheDocument();

    fireEvent.click(resumeBtn);
    expect(screen.getByRole('button', { name: 'Pausar GIF' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByAltText('Adjunto de publicación')).toBeInTheDocument();
  });

  it('reveals a censored GIF before showing its Pause/Resume controls', () => {
    render(
      <MediaGrid
        images={[
          { url: 'https://cdn.example.com/reveal-gif.gif', source: 'imgbb', index: 0, is_gif: true, warning: 'sensitive' },
        ]}
      />
    );

    expect(screen.getByText('Contenido sensible')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pausar GIF' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Mostrar/i }));
    expect(screen.getByRole('button', { name: 'Pausar GIF' })).toBeInTheDocument();
  });

  it('renders gif_video items using <video autoPlay loop muted playsInline poster> with playback toggle', () => {
    const { container } = render(
      <MediaGrid
        images={[
          {
            url: 'https://res.cloudinary.com/demo/video/upload/anim.mp4',
            source: 'cloudinary',
            index: 0,
            type: 'gif_video',
            is_gif: true,
            width: 480,
            height: 270,
            aspectRatio: 1.7778,
            variants: {
              mp4: 'https://res.cloudinary.com/demo/video/upload/anim.mp4',
              poster: 'https://res.cloudinary.com/demo/image/upload/poster.webp',
            },
          },
        ]}
      />
    );

    const video = container.querySelector('video') as HTMLVideoElement;
    expect(video).toBeTruthy();
    expect(video.src).toContain('anim.mp4');
    expect(video.poster).toContain('poster.webp');
    expect(video.autoplay).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.muted).toBe(true);
    expect(video.playsInline).toBe(true);
    expect(video.getAttribute('width')).toBe('480');
    expect(video.getAttribute('height')).toBe('270');

    const pauseMock = vi.spyOn(video, 'pause').mockImplementation(() => {});
    const playMock = vi.spyOn(video, 'play').mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Pausar GIF' }));
    expect(pauseMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Reanudar GIF' }));
    expect(playMock).toHaveBeenCalledTimes(1);
  });

  it('renders responsive srcSet, aspectRatio, and opens large variant in zoom modal for processed images', () => {
    render(
      <MediaGrid
        images={[
          {
            url: 'https://cdn.example.com/feed.webp',
            source: 'cloudinary',
            index: 0,
            type: 'image',
            width: 1080,
            height: 720,
            aspectRatio: 1.5,
            variants: {
              thumb: 'https://cdn.example.com/thumb.webp',
              feed: 'https://cdn.example.com/feed.webp',
              large: 'https://cdn.example.com/large.webp',
            },
          },
        ]}
      />
    );

    const img = screen.getByAltText('Adjunto de publicación') as HTMLImageElement;
    expect(img.src).toBe('https://cdn.example.com/feed.webp');
    expect(img.srcset).toContain('thumb.webp 320w');
    expect(img.srcset).toContain('feed.webp 1080w');
    expect(img.srcset).toContain('large.webp 2048w');
    expect(img.style.aspectRatio).toBe('1.5');

    fireEvent.click(img);
    const zoomed = screen.getByAltText('Vista ampliada') as HTMLImageElement;
    expect(zoomed.src).toBe('https://cdn.example.com/large.webp');
  });
});
