import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { applyThemeToDocument } from './themeEngine.js';
import {
  __resetOverlayChromeForTests,
  acquireDarkOverlayChrome,
  setDarkOverlayDismissing,
} from './overlayChrome.js';
import { MobileMediaViewer } from '../interfaces/mobile/components/MobileMediaViewer.js';
import { PixelDialogModal } from '../components/common/PixelDialogModal.js';
import { useDialogStore } from '../stores/dialogStore.js';

function getMeta(name: string): string | null {
  return document.querySelector(`meta[name="${name}"]`)?.getAttribute('content') ?? null;
}

describe('overlayChrome & iOS PWA light-mode dark overlay sync', () => {
  beforeEach(() => {
    __resetOverlayChromeForTests();
    document.head.innerHTML = `
      <meta name="color-scheme" content="dark" />
      <meta name="theme-color" content="#141414" />
      <meta name="apple-mobile-web-app-status-bar-style" content="black" />
    `;
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-theme-mode');
    document.documentElement.removeAttribute('style');
    document.documentElement.className = '';
    useDialogStore.setState({ isOpen: false });
  });

  it('switches Light Mode chrome to opaque black for media viewer and restores exact Light Mode meta tags on close', () => {
    applyThemeToDocument({ mode: 'light', accent: '#00dc65' });
    expect(getMeta('theme-color')).toBe('#f5f5f3');
    expect(getMeta('color-scheme')).toBe('light');
    expect(getMeta('apple-mobile-web-app-status-bar-style')).toBe('default');

    const release = acquireDarkOverlayChrome({ mode: 'opaque', opacity: 1, color: '#000000' });
    expect(document.documentElement.dataset.darkOverlay).toBe('opaque');
    expect(document.documentElement.style.getPropertyValue('--oomfy-overlay-chrome-bg')).toBe('#000000');
    expect(getMeta('theme-color')).toBe('#000000');
    expect(getMeta('color-scheme')).toBe('dark');
    expect(getMeta('apple-mobile-web-app-status-bar-style')).toBe('black-translucent');
    expect(document.documentElement.dataset.theme).toBe('light');

    setDarkOverlayDismissing(true);
    expect(document.documentElement.dataset.darkOverlayDismissing).toBe('true');

    release();
    expect(document.documentElement.dataset.darkOverlay).toBeUndefined();
    expect(document.documentElement.dataset.darkOverlayDismissing).toBeUndefined();
    expect(document.documentElement.style.getPropertyValue('--oomfy-overlay-chrome-bg')).toBe('');
    expect(getMeta('theme-color')).toBe('#f5f5f3');
    expect(getMeta('color-scheme')).toBe('light');
    expect(getMeta('apple-mobile-web-app-status-bar-style')).toBe('default');
  });

  it('blends scrim overlay color over Light Mode (#f5f5f3 -> #313131 at 0.8) and restores on close', () => {
    applyThemeToDocument({ mode: 'light', accent: '#00dc65' });
    const release = acquireDarkOverlayChrome({ mode: 'scrim', opacity: 0.8 });

    expect(document.documentElement.dataset.darkOverlay).toBe('scrim');
    expect(document.documentElement.style.getPropertyValue('--oomfy-overlay-chrome-bg')).toBe('#313131');
    expect(getMeta('theme-color')).toBe('#313131');
    expect(getMeta('color-scheme')).toBe('dark');
    expect(getMeta('apple-mobile-web-app-status-bar-style')).toBe('black-translucent');

    release();
    expect(getMeta('theme-color')).toBe('#f5f5f3');
    expect(getMeta('color-scheme')).toBe('light');
    expect(getMeta('apple-mobile-web-app-status-bar-style')).toBe('default');
  });

  it('ref-counts nested overlays so closing opaque viewer falls back to underlying scrim modal', () => {
    applyThemeToDocument({ mode: 'light', accent: '#00dc65' });
    const releaseScrim = acquireDarkOverlayChrome({ mode: 'scrim', opacity: 0.8 });
    expect(getMeta('theme-color')).toBe('#313131');

    const releaseOpaque = acquireDarkOverlayChrome({ mode: 'opaque', opacity: 1, color: '#000000' });
    expect(document.documentElement.dataset.darkOverlay).toBe('opaque');
    expect(getMeta('theme-color')).toBe('#000000');

    releaseOpaque();
    expect(document.documentElement.dataset.darkOverlay).toBe('scrim');
    expect(getMeta('theme-color')).toBe('#313131');

    releaseScrim();
    expect(document.documentElement.dataset.darkOverlay).toBeUndefined();
    expect(getMeta('theme-color')).toBe('#f5f5f3');
  });

  it('restores custom light background (#e8eef5) and preserves active dark overlay if theme re-applies', () => {
    applyThemeToDocument({ mode: 'custom', accent: '#00dc65', customBg: '#e8eef5' });
    expect(getMeta('theme-color')).toBe('#e8eef5');

    const release = acquireDarkOverlayChrome({ mode: 'opaque', opacity: 1, color: '#000000' });
    expect(getMeta('theme-color')).toBe('#000000');

    applyThemeToDocument({ mode: 'custom', accent: '#ff3366', customBg: '#e8eef5' });
    expect(document.documentElement.dataset.darkOverlay).toBe('opaque');
    expect(getMeta('theme-color')).toBe('#000000');

    release();
    expect(getMeta('theme-color')).toBe('#e8eef5');
    expect(getMeta('color-scheme')).toBe('light');
  });

  it('syncs MobileMediaViewer and PixelDialogModal chrome in Light Mode without focusing MobileMediaViewer close button', () => {
    applyThemeToDocument({ mode: 'light', accent: '#00dc65' });
    const onClose = vi.fn();

    const { unmount } = render(
      <MobileMediaViewer
        items={[{ id: '1', url: 'https://example.com/pic.webp', alt: 'Foto' }]}
        initialIndex={0}
        onClose={onClose}
      />
    );

    const closeBtn = screen.getByRole('button', { name: 'Cerrar vista ampliada' });
    expect(closeBtn).not.toHaveAttribute('autofocus');
    expect(document.activeElement).not.toBe(closeBtn);
    expect(document.documentElement.dataset.darkOverlay).toBe('opaque');
    expect(getMeta('theme-color')).toBe('#000000');

    const stage = document.querySelector('[data-viewer-stage="mobile"]') as HTMLDivElement;
    fireEvent.touchStart(stage, { touches: [{ clientX: 200, clientY: 300 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 200, clientY: 250 }] });
    expect(document.documentElement.dataset.darkOverlayDismissing).toBe('true');

    unmount();
    expect(document.documentElement.dataset.darkOverlay).toBeUndefined();
    expect(getMeta('theme-color')).toBe('#f5f5f3');

    const { unmount: unmountDialog } = render(<PixelDialogModal />);
    expect(getMeta('theme-color')).toBe('#f5f5f3');
    unmountDialog();

    useDialogStore.setState({
      isOpen: true,
      title: 'Aviso',
      message: 'Hola',
      type: 'alert',
      confirmText: 'OK',
      cancelText: 'Cancelar',
    });
    const { unmount: unmountOpenDialog } = render(<PixelDialogModal />);
    expect(document.documentElement.dataset.darkOverlay).toBe('scrim');
    expect(getMeta('theme-color')).toBe('#313131');
    unmountOpenDialog();
    expect(getMeta('theme-color')).toBe('#f5f5f3');
  });

  it('restores meta color-scheme to light dark when closing dark overlay in system mode resolved to light', () => {
    const origMatchMedia = window.matchMedia;
    try {
      window.matchMedia = ((q: string) => ({
        matches: q.includes('light'),
        media: q,
        addEventListener: () => {},
        removeEventListener: () => {},
      })) as unknown as typeof window.matchMedia;

      applyThemeToDocument({ mode: 'system', accent: '#00dc65' });
      expect(getMeta('color-scheme')).toBe('light dark');
      expect(document.documentElement.style.colorScheme).toBe('light');
      expect(getMeta('theme-color')).toBe('#f5f5f3');

      const release = acquireDarkOverlayChrome({ mode: 'opaque', opacity: 1, color: '#000000' });
      expect(getMeta('color-scheme')).toBe('dark');
      expect(getMeta('theme-color')).toBe('#000000');

      release();
      expect(getMeta('color-scheme')).toBe('light dark');
      expect(document.documentElement.style.colorScheme).toBe('light');
      expect(getMeta('theme-color')).toBe('#f5f5f3');
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });
});
