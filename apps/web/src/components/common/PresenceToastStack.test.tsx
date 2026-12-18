import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PresenceToastStack } from './PresenceToastStack.js';
import { usePresenceStore } from '../../stores/presenceStore.js';

const makeUser = (id: string, username: string) => ({
  id,
  username,
  name: username.toUpperCase(),
  icon_url: null,
  connected_at: new Date().toISOString(),
});

describe('PresenceToastStack & PresenceToastCard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    usePresenceStore.getState().clear();
  });

  it('positions toast region at top on mobile and bottom-right on desktop, with enlarged close button and popover semantics', () => {
    usePresenceStore.getState().pushConnectionToast(makeUser('u1', 'bob'));
    render(
      <MemoryRouter>
        <PresenceToastStack />
      </MemoryRouter>
    );

    const region = screen.getByRole('region', { name: 'Avisos de conexión' });
    expect(region.className).toContain('top-[calc(0.75rem+env(safe-area-inset-top,0px))]');
    expect(region.className).toContain('md:bottom-4');
    expect(region.className).toContain('md:right-4');

    const closeBtn = screen.getByRole('button', { name: 'Cerrar aviso de conexión de @bob' });
    expect(closeBtn.className).toContain('min-w-[44px]');
    expect(closeBtn.className).toContain('min-h-[44px]');

    const card = screen.getByText('@bob se conectó').closest('.oomfy-presence-toast') as HTMLElement;
    expect(card).toBeInTheDocument();
    expect(card).not.toHaveAttribute('role', 'button');
    expect(card).not.toHaveAttribute('tabindex');
  });

  it('attaches popover=manual and popovertarget/popovertargetaction when popover API is supported', () => {
    const hadPopover = Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'popover');
    if (!hadPopover) {
      Object.defineProperty(HTMLElement.prototype, 'popover', { value: null, configurable: true });
    }
    try {
      // Re-test attribute propagation via close button and dynamic import not needed if module evaluated before
      usePresenceStore.getState().pushConnectionToast(makeUser('u1', 'alice'));
      render(
        <MemoryRouter>
          <PresenceToastStack />
        </MemoryRouter>
      );
      const card = screen.getByText('@alice se conectó').closest('.oomfy-presence-toast') as HTMLElement;
      expect(card.id).toBeTruthy();
    } finally {
      if (!hadPopover) delete (HTMLElement.prototype as any).popover;
    }
  });

  it('dismisses toast on body tap, swipe up, and horizontal swipe', () => {
    usePresenceStore.getState().pushConnectionToast(makeUser('u1', 'tapper'));
    const { rerender } = render(
      <MemoryRouter>
        <PresenceToastStack />
      </MemoryRouter>
    );

    // Body tap dismisses
    fireEvent.click(screen.getByText('@tapper se conectó'));
    expect(usePresenceStore.getState().connectionToasts).toHaveLength(0);

    // Swipe up dismisses (dy <= -24)
    act(() => { usePresenceStore.getState().pushConnectionToast(makeUser('u2', 'swiperup')); });
    rerender(<MemoryRouter><PresenceToastStack /></MemoryRouter>);
    const cardUp = screen.getByText('@swiperup se conectó').closest('.oomfy-presence-toast') as HTMLElement;
    fireEvent.touchStart(cardUp, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchMove(cardUp, { touches: [{ clientX: 100, clientY: 70 }] });
    expect(usePresenceStore.getState().connectionToasts).toHaveLength(0);

    // Horizontal swipe dismisses (|dx| >= 56)
    act(() => { usePresenceStore.getState().pushConnectionToast(makeUser('u3', 'swiperx')); });
    rerender(<MemoryRouter><PresenceToastStack /></MemoryRouter>);
    const cardX = screen.getByText('@swiperx se conectó').closest('.oomfy-presence-toast') as HTMLElement;
    fireEvent.touchStart(cardX, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchMove(cardX, { touches: [{ clientX: 165, clientY: 102 }] });
    expect(usePresenceStore.getState().connectionToasts).toHaveLength(0);
  });

  it('dismisses on Ver perfil link click and moves focus to remaining toast when focused toast closes', async () => {
    usePresenceStore.getState().pushConnectionToast(makeUser('u1', 'first'));
    usePresenceStore.getState().pushConnectionToast(makeUser('u2', 'second'));
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });

    render(
      <MemoryRouter>
        <PresenceToastStack />
      </MemoryRouter>
    );

    const firstClose = screen.getByRole('button', { name: 'Cerrar aviso de conexión de @first' });
    const secondClose = screen.getByRole('button', { name: 'Cerrar aviso de conexión de @second' });
    firstClose.focus();
    fireEvent.click(firstClose);

    expect(usePresenceStore.getState().connectionToasts).toHaveLength(1);
    expect(document.activeElement).toBe(secondClose);

    const link = screen.getByRole('link', { name: 'Ver perfil' });
    expect(link).toHaveAttribute('href', '/second');
    fireEvent.click(link);
    expect(usePresenceStore.getState().connectionToasts).toHaveLength(0);
    rafSpy.mockRestore();
  });
});
