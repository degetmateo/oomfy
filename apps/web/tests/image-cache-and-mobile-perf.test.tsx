import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ImageMemoryCache } from '../src/utils/imageCache.js';
import { PixelAvatar } from '../src/components/common/PixelAvatar.js';
import { MediaGrid } from '../src/components/publication/MediaGrid.js';
import { ChatMessageMedia } from '../src/components/chat/ChatMessageMedia.js';
import { ProfileMediaGrid } from '../src/components/profile/ProfileMediaGrid.js';
import { MediaViewerContent } from '../src/interfaces/shared/MediaViewerContent.js';
import { EmbedCardShell } from '../src/components/publication/EmbedCardShell.js';
import { WeeklyTopMediaPreview } from '../src/components/layout/WeeklyTopMediaPreview.js';
import { MobileBottomNav } from '../src/components/layout/MobileBottomNav.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { RoutePrefetchService } from '../src/services/RoutePrefetchService.js';

describe('ImageMemoryCache, Loading Skeletons, Error Fallbacks & Mobile Performance', () => {
  beforeEach(() => {
    ImageMemoryCache.clear();
    vi.clearAllMocks();
  });

  it('tracks cached images, natural dimensions, invalidation, and clear', () => {
    const url = 'https://img.example.com/a.png';
    expect(ImageMemoryCache.has(url)).toBe(false);
    expect(ImageMemoryCache.getDimensions(url)).toBeUndefined();

    ImageMemoryCache.mark(url, { width: 640, height: 360 });
    expect(ImageMemoryCache.has(url)).toBe(true);
    expect(ImageMemoryCache.getDimensions(url)).toEqual({ width: 640, height: 360 });

    ImageMemoryCache.invalidate(url);
    expect(ImageMemoryCache.has(url)).toBe(false);
    expect(ImageMemoryCache.getDimensions(url)).toBeUndefined();

    ImageMemoryCache.mark(url, { width: 320, height: 240 });
    ImageMemoryCache.clear();
    expect(ImageMemoryCache.has(url)).toBe(false);
    expect(ImageMemoryCache.getDimensions(url)).toBeUndefined();
  });

  it('renders PixelAvatar with loading skeleton before load, instant on remount, and initials on error', () => {
    const testUrl = 'https://img.example.com/avatar.png';
    const { unmount } = render(<PixelAvatar src={testUrl} username="test" />);
    const img = screen.getByRole('img');
    const frame = img.closest('.oomfy-media-frame') as HTMLElement;
    expect(frame.getAttribute('aria-busy')).toBe('true');
    expect(img.className).toContain('opacity-0');

    fireEvent.load(img);
    expect(ImageMemoryCache.has(testUrl)).toBe(true);
    expect(frame.getAttribute('aria-busy')).toBeNull();
    expect(img.className).toContain('opacity-100');
    unmount();

    // Remounting a cached avatar renders immediately eager, sync, and without aria-busy
    const remount = render(<PixelAvatar src={testUrl} username="test" />);
    const cachedImg = remount.getByRole('img');
    expect(cachedImg.getAttribute('loading')).toBe('eager');
    expect(cachedImg.getAttribute('decoding')).toBe('sync');
    expect(cachedImg.closest('.oomfy-media-frame')?.getAttribute('aria-busy')).toBeNull();
    expect(cachedImg.className).toContain('opacity-100');

    // Error falls back cleanly to initials
    fireEvent.error(cachedImg);
    expect(remount.getByText('TE')).toBeInTheDocument();
  });

  it('MediaGrid shows reserved skeleton before load, caches legacy dims, and shows retryable error instead of vanishing', () => {
    const mediaUrl = 'https://img.example.com/legacy-photo.jpg';
    const { container, unmount } = render(<MediaGrid images={[{ url: mediaUrl, type: 'image' }]} />);
    const img = screen.getByAltText('Adjunto de publicación') as HTMLImageElement;
    const frame = img.closest('.oomfy-media-frame') as HTMLElement;

    expect(frame.getAttribute('aria-busy')).toBe('true');
    expect(frame.className).toContain('min-h-[200px]');
    expect(frame.className).toContain('min-w-[260px]');

    Object.defineProperty(img, 'naturalWidth', { value: 400, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 200, configurable: true });
    fireEvent.load(img);
    expect(frame.getAttribute('aria-busy')).toBeNull();
    expect(ImageMemoryCache.getDimensions(mediaUrl)).toEqual({ width: 400, height: 200 });
    unmount();

    // Remount uses cached image & cached dimensions immediately
    const remount = render(<MediaGrid images={[{ url: mediaUrl, type: 'image' }]} />);
    const cachedImg = remount.getByAltText('Adjunto de publicación') as HTMLImageElement;
    expect(cachedImg.getAttribute('loading')).toBe('eager');
    expect(cachedImg.getAttribute('decoding')).toBe('sync');
    expect(cachedImg.closest('.oomfy-media-frame')?.getAttribute('aria-busy')).toBeNull();
    expect(cachedImg.style.aspectRatio).toBe('2');

    // Failure keeps the slot visible with retry button
    fireEvent.error(cachedImg);
    expect(remount.getByText('No se pudo cargar la imagen')).toBeInTheDocument();
    fireEvent.click(remount.getByRole('button', { name: /Reintentar/i }));
    expect(remount.getByAltText('Adjunto de publicación')).toBeInTheDocument();
    expect(ImageMemoryCache.has(mediaUrl)).toBe(false);
    expect(container).toBeTruthy();
  });

  it('ChatMessageMedia shows loading skeleton, caches on load, and renders retryable error on failure', () => {
    const url = 'https://img.example.com/chat-img.webp';
    const { unmount } = render(<ChatMessageMedia mediaUrls={[url]} />);
    const img = screen.getByAltText('Adjunto');
    expect(img.closest('.oomfy-media-frame')?.getAttribute('aria-busy')).toBe('true');

    fireEvent.load(img);
    expect(ImageMemoryCache.has(url)).toBe(true);
    expect(img.closest('.oomfy-media-frame')?.getAttribute('aria-busy')).toBeNull();
    unmount();

    render(<ChatMessageMedia mediaUrls={[url]} />);
    const cachedImg = screen.getByAltText('Adjunto');
    expect(cachedImg.getAttribute('loading')).toBe('eager');
    expect(cachedImg.getAttribute('decoding')).toBe('sync');
    expect(cachedImg.closest('.oomfy-media-frame')?.getAttribute('aria-busy')).toBeNull();

    fireEvent.error(cachedImg);
    expect(screen.getByText('No se pudo cargar la imagen')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Reintentar/i }));
    expect(screen.getByAltText('Adjunto')).toBeInTheDocument();
  });

  it('shows loading and compact error fallbacks in ProfileMediaGrid, MediaViewerContent, EmbedCardShell, and WeeklyTopMediaPreview', () => {
    const pub = {
      id: 'p1',
      author: { id: 'u1', username: 'alice', name: 'Alice', role: 'member', icon_url: null, banner_url: null },
      type: 'default',
      content: '',
      created_at: new Date().toISOString(),
      parent_publication_id: null,
      root_publication_id: null,
      images: [{ url: 'https://img.example.com/grid-fail.webp', source: 'imgbb', index: 0 }],
      embeds: [],
      upvotes_count: 0,
      shares_count: 0,
      quotes_count: 0,
      comments_count: 0,
    } as any;

    const grid = render(
      <MemoryRouter>
        <ProfileMediaGrid posts={[pub]} loadingPosts={false} isFetchingNextPage={false} loadMoreRef={{ current: null }} />
      </MemoryRouter>
    );
    const gridImg = grid.getByAltText('Contenido multimedia de publicación');
    expect(gridImg.closest('.oomfy-media-frame')?.getAttribute('aria-busy')).toBe('true');
    fireEvent.error(gridImg);
    expect(grid.getByText('Error')).toBeInTheDocument();
    grid.unmount();

    const viewer = render(
      <MediaViewerContent
        item={{ id: 'v1', url: 'https://img.example.com/viewer-fail.webp', alt: 'Vista ampliada' }}
        transformStyle={{}}
      />
    );
    expect(viewer.container.querySelector('[data-viewer-loading="true"]')).toBeInTheDocument();
    fireEvent.error(viewer.getByAltText('Vista ampliada'));
    expect(viewer.getByText('No se pudo cargar la imagen')).toBeInTheDocument();
    expect(viewer.getByRole('button', { name: /Reintentar/i })).toBeInTheDocument();
    viewer.unmount();

    const embed = render(
      <EmbedCardShell
        href="https://example.com"
        onOpen={vi.fn()}
        badgeLabel="Web"
        title="Example"
        thumb="https://img.example.com/embed-fail.webp"
      />
    );
    const embedImg = embed.getByAltText('Example');
    expect(embedImg.closest('.oomfy-media-frame')?.getAttribute('aria-busy')).toBe('true');
    fireEvent.error(embedImg);
    expect(embed.getByText('Error')).toBeInTheDocument();
    embed.unmount();

    const weekly = render(<WeeklyTopMediaPreview publication={pub} />);
    const weeklyImg = weekly.getByAltText('Multimedia de la publicación destacada');
    expect(weeklyImg.closest('.oomfy-media-frame')?.getAttribute('aria-busy')).toBe('true');
    fireEvent.error(weeklyImg);
    expect(weekly.getByText('Error')).toBeInTheDocument();
  });

  it('MobileBottomNav includes touch-manipulation and triggers prefetch on pointerdown', () => {
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u1', username: 'tester', name: 'Tester', role: 'user' } as any,
    });
    const prefetchSpy = vi.spyOn(RoutePrefetchService, 'prefetchRouteData').mockImplementation(() => {});
    const client = new QueryClient();

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <MobileBottomNav />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const nav = screen.getByRole('navigation', { name: /navegación móvil/i });
    expect(nav.className).toContain('touch-manipulation');

    const homeLink = screen.getByRole('link', { name: /inicio/i });
    fireEvent.pointerDown(homeLink);
    expect(prefetchSpy).toHaveBeenCalledWith(client, '/');
  });
});
