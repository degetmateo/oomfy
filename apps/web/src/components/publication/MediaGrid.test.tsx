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

  it('expands a wide/short single image proportionally to fill available width', () => {
    const { container } = render(
      <MediaGrid
        images={[
          {
            url: 'https://cdn.example.com/wide-short.webp',
            source: 'imgbb',
            index: 0,
            type: 'image',
            width: 220,
            height: 48,
            aspectRatio: 4.5833,
          },
        ]}
      />
    );

    const outer = container.querySelector('[data-no-card-nav="true"]') as HTMLElement;
    const img = screen.getByAltText('Adjunto de publicación');
    expect(outer).toHaveAttribute('data-single-media-expanded', 'true');
    expect(outer.style.width).toBe('min(100%, 2108px)');
    expect(outer.className).not.toContain('w-fit');
    expect(img.className).toContain('w-full');
    expect(img.className).not.toContain('w-auto');
  });

  it('expands small square single image up to 460px in normal mode and 240px in compact mode', () => {
    const { container, rerender } = render(
      <MediaGrid
        images={[
          {
            url: 'https://cdn.example.com/square.webp',
            source: 'imgbb',
            index: 0,
            type: 'image',
            width: 200,
            height: 200,
          },
        ]}
      />
    );

    let outer = container.querySelector('[data-no-card-nav="true"]') as HTMLElement;
    expect(outer).toHaveAttribute('data-single-media-expanded', 'true');
    expect(outer.style.width).toBe('min(100%, 460px)');

    rerender(
      <MediaGrid
        compact
        images={[
          {
            url: 'https://cdn.example.com/square.webp',
            source: 'imgbb',
            index: 0,
            type: 'image',
            width: 200,
            height: 200,
          },
        ]}
      />
    );

    outer = container.querySelector('[data-no-card-nav="true"]') as HTMLElement;
    expect(outer).toHaveAttribute('data-single-media-expanded', 'true');
    expect(outer.style.width).toBe('min(100%, 240px)');
  });

  it('does not expand tall single images whose height meets or exceeds threshold', () => {
    const { container, rerender } = render(
      <MediaGrid
        images={[
          {
            url: 'https://cdn.example.com/tall-1.webp',
            source: 'imgbb',
            index: 0,
            type: 'image',
            width: 300,
            height: 500,
          },
        ]}
      />
    );

    let outer = container.querySelector('[data-no-card-nav="true"]') as HTMLElement;
    let img = screen.getByAltText('Adjunto de publicación');
    expect(outer).not.toHaveAttribute('data-single-media-expanded');
    expect(outer.className).toContain('w-fit');
    expect(img.className).toContain('w-auto');

    rerender(
      <MediaGrid
        images={[
          {
            url: 'https://cdn.example.com/tall-2.webp',
            source: 'imgbb',
            index: 0,
            type: 'image',
            width: 1080,
            height: 1920,
          },
        ]}
      />
    );

    outer = container.querySelector('[data-no-card-nav="true"]') as HTMLElement;
    img = screen.getByAltText('Adjunto de publicación');
    expect(outer).not.toHaveAttribute('data-single-media-expanded');
    expect(outer.className).toContain('w-fit');
    expect(img.className).toContain('w-auto');
  });

  it('detects legacy image dimensions on load and expands only short images', () => {
    const { container, rerender } = render(
      <MediaGrid
        images={[
          {
            url: 'https://cdn.example.com/legacy-short.png',
            source: 'imgbb',
            index: 0,
          },
        ]}
      />
    );

    const shortImg = screen.getByAltText('Adjunto de publicación') as HTMLImageElement;
    Object.defineProperty(shortImg, 'naturalWidth', { value: 200, configurable: true });
    Object.defineProperty(shortImg, 'naturalHeight', { value: 50, configurable: true });
    fireEvent.load(shortImg);

    let outer = container.querySelector('[data-no-card-nav="true"]') as HTMLElement;
    expect(outer).toHaveAttribute('data-single-media-expanded', 'true');
    expect(outer.style.width).toBe('min(100%, 1840px)');

    rerender(
      <MediaGrid
        images={[
          {
            url: 'https://cdn.example.com/legacy-tall.png',
            source: 'imgbb',
            index: 0,
          },
        ]}
      />
    );

    const tallImg = screen.getByAltText('Adjunto de publicación') as HTMLImageElement;
    Object.defineProperty(tallImg, 'naturalWidth', { value: 400, configurable: true });
    Object.defineProperty(tallImg, 'naturalHeight', { value: 600, configurable: true });
    fireEvent.load(tallImg);

    outer = container.querySelector('[data-no-card-nav="true"]') as HTMLElement;
    expect(outer).not.toHaveAttribute('data-single-media-expanded');
    expect(tallImg.className).toContain('w-auto');
  });

  it('expands a small single gif_video proportionally', () => {
    const { container } = render(
      <MediaGrid
        images={[
          {
            url: 'https://res.cloudinary.com/demo/video/upload/small.mp4',
            source: 'cloudinary',
            index: 0,
            type: 'gif_video',
            is_gif: true,
            width: 480,
            height: 270,
            variants: {
              mp4: 'https://res.cloudinary.com/demo/video/upload/small.mp4',
              poster: 'https://res.cloudinary.com/demo/image/upload/small-poster.webp',
            },
          },
        ]}
      />
    );

    const outer = container.querySelector('[data-no-card-nav="true"]') as HTMLElement;
    const video = container.querySelector('video') as HTMLVideoElement;
    expect(outer).toHaveAttribute('data-single-media-expanded', 'true');
    expect(outer.style.width).toBe('min(100%, 818px)');
    expect(video.className).toContain('w-full');
  });

  it('keeps standard 2-column grid layout for multiple images without single-media expansion', () => {
    const { container } = render(
      <MediaGrid
        images={[
          { url: 'https://cdn.example.com/1.webp', source: 'imgbb', index: 0, width: 200, height: 50 },
          { url: 'https://cdn.example.com/2.webp', source: 'imgbb', index: 1, width: 200, height: 50 },
        ]}
      />
    );

    const outer = container.querySelector('[data-no-card-nav="true"]') as HTMLElement;
    expect(outer).not.toHaveAttribute('data-single-media-expanded');
    expect(outer.className).toContain('grid-cols-2');
  });
});
