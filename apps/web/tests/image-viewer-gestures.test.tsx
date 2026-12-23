import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ImageViewerModal, ViewerMediaItem } from '../src/components/common/ImageViewerModal.js';
import { MediaGrid } from '../src/components/publication/MediaGrid.js';
import { InterfaceModeProvider } from '../src/interfaces/core/InterfaceModeContext.js';

const multiItems: ViewerMediaItem[] = [
  { id: 'm1', url: 'https://example.com/photo-1.webp', alt: 'Foto 1' },
  { id: 'm2', url: 'https://example.com/anim-2.gif', isGif: true, alt: 'GIF 2' },
  {
    id: 'm3',
    url: 'https://example.com/clip-3.mp4',
    posterUrl: 'https://example.com/clip-3.webp',
    isGifVideo: true,
    alt: 'GIF video 3',
  },
];

function renderWithMode(mode: 'desktop' | 'mobile', ui: React.ReactElement) {
  return render(<InterfaceModeProvider forcedMode={mode}>{ui}</InterfaceModeProvider>);
}

describe('DesktopMediaViewer', () => {
  it('supports single-image wheel zoom, toolbar controls, mouse drag-to-pan, backdrop close, and Escape', () => {
    const onClose = vi.fn();
    renderWithMode('desktop', <ImageViewerModal imageUrl="https://example.com/photo.png" onClose={onClose} />);

    const dialog = document.querySelector('dialog') as HTMLDialogElement;
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('data-viewer-surface', 'desktop');
    expect(dialog).not.toHaveAttribute('role', 'dialog');
    expect(dialog).not.toHaveAttribute('aria-modal');
    expect(screen.queryByTestId('desktop-viewer-prev')).not.toBeInTheDocument();
    expect(screen.queryByTestId('desktop-viewer-next')).not.toBeInTheDocument();

    const img = screen.getByAltText('Vista ampliada') as HTMLImageElement;
    const stage = dialog.querySelector('[data-viewer-stage="desktop"]') as HTMLDivElement;

    // Dragging on stage pans the image and must NOT trigger backdrop close on release
    fireEvent.mouseDown(stage, { button: 0, buttons: 1, clientX: 100, clientY: 100 });
    fireEvent.mouseMove(window, { buttons: 1, clientX: 130, clientY: 140 });
    fireEvent.mouseUp(stage);
    fireEvent.click(stage);
    expect(img.style.transform).toContain('translate(30px, 40px)');
    expect(onClose).not.toHaveBeenCalled();

    // Clicking directly on image must NOT close
    fireEvent.click(img);
    expect(onClose).not.toHaveBeenCalled();

    // Native wheel zoom prevents default background scroll
    const wheelEvt = new WheelEvent('wheel', { deltaY: -120, cancelable: true, bubbles: true });
    let notCanceled = true;
    act(() => { notCanceled = dialog.dispatchEvent(wheelEvt); });
    expect(notCanceled).toBe(false);
    expect(wheelEvt.defaultPrevented).toBe(true);
    expect(screen.getByText('125%')).toBeInTheDocument();

    // Toolbar zoom out & reset
    fireEvent.click(screen.getByRole('button', { name: 'Alejar imagen' }));
    expect(screen.getByText('95%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Restablecer zoom/i }));
    expect(screen.getByText('100%')).toBeInTheDocument();

    // Clicking empty stage closes
    fireEvent.mouseDown(stage, { button: 0, buttons: 1, clientX: 10, clientY: 10 });
    fireEvent.mouseUp(stage);
    fireEvent.click(stage);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Escape fallback closes
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('shows left/right nav buttons, handles ArrowLeft/ArrowRight, renders gif_video, and resets zoom on slide change', () => {
    renderWithMode('desktop', <ImageViewerModal items={multiItems} initialIndex={0} onClose={vi.fn()} />);

    const prevBtn = screen.getByTestId('desktop-viewer-prev') as HTMLButtonElement;
    const nextBtn = screen.getByTestId('desktop-viewer-next') as HTMLButtonElement;
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).not.toBeDisabled();
    expect(screen.getByText('1 / 3')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Acercar imagen' }));
    expect(screen.getByText('130%')).toBeInTheDocument();

    fireEvent.click(nextBtn);
    expect(screen.getByText('2 / 3')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(prevBtn).not.toBeDisabled();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('3 / 3')).toBeInTheDocument();
    expect(nextBtn).toBeDisabled();
    const video = document.querySelector('dialog video') as HTMLVideoElement;
    expect(video).toBeTruthy();
    expect(video.src).toContain('clip-3.mp4');

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByText('2 / 3')).toBeInTheDocument();
  });
});

describe('MobileMediaViewer', () => {
  it('omits left/right buttons, supports horizontal swipe navigation, and respects boundaries', () => {
    renderWithMode('mobile', <ImageViewerModal items={multiItems} initialIndex={0} onClose={vi.fn()} />);

    const dialog = document.querySelector('dialog') as HTMLDialogElement;
    expect(dialog).toHaveAttribute('data-viewer-surface', 'mobile');
    expect(screen.queryByTestId('desktop-viewer-prev')).not.toBeInTheDocument();
    expect(screen.queryByTestId('desktop-viewer-next')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /anterior|siguiente/i })).not.toBeInTheDocument();
    expect(screen.getByText('1 / 3')).toBeInTheDocument();

    const stage = dialog.querySelector('[data-viewer-stage="mobile"]') as HTMLDivElement;

    // Boundary swipe right at index 0 stays at 1 / 3
    fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 200 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 240, clientY: 200 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 240, clientY: 200 }] });
    expect(screen.getByText('1 / 3')).toBeInTheDocument();

    // Swipe left advances to 2 / 3
    fireEvent.touchStart(stage, { touches: [{ clientX: 260, clientY: 200 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 120, clientY: 200 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 120, clientY: 200 }] });
    expect(screen.getByText('2 / 3')).toBeInTheDocument();

    // Swipe right goes back to 1 / 3
    fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 200 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 240, clientY: 200 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 240, clientY: 200 }] });
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
  });

  it('dismisses on upward swipe, springs back on short swipe up, and ignores downward drag', () => {
    const onClose = vi.fn();
    renderWithMode('mobile', <ImageViewerModal items={multiItems} initialIndex={0} onClose={onClose} />);
    const stage = document.querySelector('[data-viewer-stage="mobile"]') as HTMLDivElement;

    // Downward drag does NOT dismiss
    fireEvent.touchStart(stage, { touches: [{ clientX: 200, clientY: 150 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 200, clientY: 320 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 200, clientY: 320 }] });
    expect(onClose).not.toHaveBeenCalled();

    // Short upward drag springs back without closing
    fireEvent.touchStart(stage, { touches: [{ clientX: 200, clientY: 300 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 200, clientY: 270 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 200, clientY: 270 }] });
    expect(onClose).not.toHaveBeenCalled();

    // Full upward swipe dismisses
    fireEvent.touchStart(stage, { touches: [{ clientX: 200, clientY: 320 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 200, clientY: 180 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 200, clientY: 180 }] });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('supports two-finger pinch zoom-in/out and pans while zoomed without switching slides or dismissing', () => {
    const onClose = vi.fn();
    renderWithMode('mobile', <ImageViewerModal items={multiItems} initialIndex={0} onClose={onClose} />);
    const stage = document.querySelector('[data-viewer-stage="mobile"]') as HTMLDivElement;
    const img = screen.getByAltText('Foto 1') as HTMLImageElement;

    // Pinch zoom-in to 200%
    fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 200 }, { clientX: 200, clientY: 200 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 50, clientY: 200 }, { clientX: 250, clientY: 200 }] });
    expect(screen.getByText('200%')).toBeInTheDocument();
    expect(img.style.transform).toContain('scale(2)');

    // Pinch zoom-out to 120% stays zoomed
    fireEvent.touchMove(stage, { touches: [{ clientX: 90, clientY: 200 }, { clientX: 210, clientY: 200 }] });
    expect(screen.getByText('120%')).toBeInTheDocument();

    // Single finger pan while zoomed must NOT change slide or dismiss
    fireEvent.touchEnd(stage, { touches: [{ clientX: 125, clientY: 200 }], changedTouches: [{ clientX: 210, clientY: 200 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 25, clientY: 50 }] });
    expect(img.style.transform).toContain('translate(-100px, -150px)');
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 25, clientY: 50 }] });
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // Pinch below 1x snaps back to 100% on release
    fireEvent.touchStart(stage, { touches: [{ clientX: 100, clientY: 200 }, { clientX: 200, clientY: 200 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 125, clientY: 200 }, { clientX: 175, clientY: 200 }] });
    fireEvent.touchEnd(stage, { touches: [], changedTouches: [{ clientX: 125, clientY: 200 }, { clientX: 175, clientY: 200 }] });
    expect(img.style.transform).toContain('scale(1)');
  });
});

describe('MediaGrid multi-media & gif_video viewer integration', () => {
  it('opens gif_video in viewer on media click while keeping inline pause button, and preserves spoiler gate in viewer', () => {
    const { container } = renderWithMode(
      'desktop',
      <MediaGrid
        images={[
          {
            url: 'https://res.cloudinary.com/demo/video/upload/loop.mp4',
            source: 'cloudinary',
            index: 0,
            type: 'gif_video',
            is_gif: true,
            variants: {
              mp4: 'https://res.cloudinary.com/demo/video/upload/loop.mp4',
              poster: 'https://res.cloudinary.com/demo/image/upload/poster.webp',
            },
          },
          {
            url: 'https://cdn.example.com/secret-2.webp',
            source: 'cloudinary',
            index: 1,
            warning: 'spoiler',
          },
        ]}
      />
    );

    const inlineVideo = container.querySelector('video') as HTMLVideoElement;
    const pauseSpy = vi.spyOn(inlineVideo, 'pause').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: 'Pausar GIF' }));
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(document.querySelector('dialog')).not.toBeInTheDocument();

    fireEvent.click(inlineVideo);
    const dialog = document.querySelector('dialog') as HTMLDialogElement;
    expect(dialog).toBeInTheDocument();
    expect(dialog.querySelector('video')).toBeTruthy();

    fireEvent.click(screen.getByTestId('desktop-viewer-next'));
    expect(dialog.textContent).toContain('Spoiler');
    const revealBtn = Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent?.includes('Mostrar'))!;
    fireEvent.click(revealBtn);
    const revealedImg = dialog.querySelector('img') as HTMLImageElement;
    expect(revealedImg.className).not.toContain('blur-2xl');
  });
});
