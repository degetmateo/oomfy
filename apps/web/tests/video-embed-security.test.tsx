import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { VideoEmbed } from '@oomfy/shared';
import { PublicationEmbedItem } from '../src/components/publication/PublicationEmbedItem.js';
import { ViewActivityProvider } from '../src/contexts/ViewActivityContext.js';
import { UrlHelper } from '../src/utils/UrlHelper.js';

describe('Direct Video Embed Player & Security', () => {
  const validVideo: VideoEmbed = {
    type: 'video',
    url: 'https://cdn.example.com/clips/demo.mp4',
    media_url: 'https://cdn.example.com/clips/demo.mp4',
    mime_type: 'video/mp4',
    title: 'demo.mp4',
    site_name: 'cdn.example.com',
  };

  it('validates direct video URLs strictly (https only, no localhost/private IPs/credentials)', () => {
    expect(UrlHelper.isSafeDirectVideoUrl('https://cdn.example.com/video.mp4')).toBe(true);
    expect(UrlHelper.isSafeDirectVideoUrl('http://cdn.example.com/video.mp4')).toBe(false);
    expect(UrlHelper.isSafeDirectVideoUrl('javascript:alert(1)')).toBe(false);
    expect(UrlHelper.isSafeDirectVideoUrl('data:video/mp4;base64,AAAA')).toBe(false);
    expect(UrlHelper.isSafeDirectVideoUrl('https://localhost/video.mp4')).toBe(false);
    expect(UrlHelper.isSafeDirectVideoUrl('https://127.0.0.1/video.mp4')).toBe(false);
    expect(UrlHelper.isSafeDirectVideoUrl('https://169.254.169.254/video.mp4')).toBe(false);
    expect(UrlHelper.isSafeDirectVideoUrl('https://user:pass@cdn.example.com/video.mp4')).toBe(false);
  });

  it('uses click-to-play so no <video> network request occurs before user interaction, then mounts controlled HTML5 <video>', () => {
    const { container } = render(
      <MemoryRouter>
        <ViewActivityProvider isActive viewKey="/">
          <PublicationEmbedItem embed={validVideo} />
        </ViewActivityProvider>
      </MemoryRouter>
    );

    expect(container.querySelector('video')).toBeNull();
    const playBtn = screen.getByRole('button', { name: /Reproducir video demo\.mp4/i });
    fireEvent.click(playBtn);

    const videoEl = container.querySelector('video') as HTMLVideoElement | null;
    expect(videoEl).not.toBeNull();
    expect(videoEl).toHaveAttribute('controls');
    expect(videoEl).toHaveAttribute('playsinline');
    expect(videoEl).toHaveAttribute('width', '1280');
    expect(videoEl).toHaveAttribute('height', '720');
    expect(videoEl).toHaveAttribute('preload', 'metadata');

    const sourceEl = videoEl?.querySelector('source');
    expect(sourceEl).toHaveAttribute('src', 'https://cdn.example.com/clips/demo.mp4');
    expect(sourceEl).toHaveAttribute('type', 'video/mp4');
  });

  it('pauses/unmounts video playback when view becomes inactive and shows safe fallback on media error', () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <ViewActivityProvider isActive viewKey="/">
          <PublicationEmbedItem embed={validVideo} />
        </ViewActivityProvider>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Reproducir video demo\.mp4/i }));
    const videoEl = container.querySelector('video')!;
    const pauseSpy = vi.spyOn(videoEl, 'pause').mockImplementation(() => {});

    // Simulate media load error -> shows safe external warning link
    fireEvent(videoEl, new Event('error'));
    expect(screen.getByText(/No se pudo reproducir el video aquí/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Abrir enlace$/i })).toHaveAttribute(
      'href',
      `/external?url=${encodeURIComponent(validVideo.url)}`
    );

    // Retry and deactivate view -> stops playback
    fireEvent.click(screen.getByRole('button', { name: /Reintentar/i }));
    const retryVideo = container.querySelector('video')!;
    vi.spyOn(retryVideo, 'pause').mockImplementation(() => {});

    rerender(
      <MemoryRouter>
        <ViewActivityProvider isActive={false} viewKey="/">
          <PublicationEmbedItem embed={validVideo} />
        </ViewActivityProvider>
      </MemoryRouter>
    );

    expect(container.querySelector('video')).toBeNull();
    expect(pauseSpy).not.toThrow();
  });

  it('falls back to plain external link card when embed media_url fails safety check', () => {
    const unsafeVideo: VideoEmbed = {
      type: 'video',
      url: 'http://cdn.example.com/unsafe.mp4',
      media_url: 'http://cdn.example.com/unsafe.mp4',
      mime_type: 'video/mp4',
      title: 'Unsafe video',
    };

    const { container } = render(
      <MemoryRouter>
        <ViewActivityProvider isActive viewKey="/">
          <PublicationEmbedItem embed={unsafeVideo} />
        </ViewActivityProvider>
      </MemoryRouter>
    );

    expect(container.querySelector('video')).toBeNull();
    expect(screen.queryByRole('button', { name: /Reproducir/i })).toBeNull();
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      `/external?url=${encodeURIComponent(unsafeVideo.url)}`
    );
  });
});
