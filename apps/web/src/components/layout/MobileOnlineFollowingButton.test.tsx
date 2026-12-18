import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { MobileOnlineFollowingButton } from './MobileOnlineFollowingButton.js';
import { ApiClient } from '../../services/api.js';
import { useAuthStore } from '../../stores/authStore.js';
import { usePresenceStore } from '../../stores/presenceStore.js';

function mockMatchMedia(isCompact: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('max-width: 1023px') ? isCompact : !isCompact,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function makeUsers(count: number) {
  const base = Date.parse('2026-12-18T12:00:00Z');
  return Array.from({ length: count }, (_, idx) => {
    const n = idx + 1;
    return {
      id: `u-${n}`,
      username: `user${n}`,
      name: `User ${n}`,
      icon_url: null,
      connected_at: new Date(base + n * 1000).toISOString(),
    };
  });
}

describe('MobileOnlineFollowingButton & OnlineFollowingModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    usePresenceStore.getState().clear();
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u-me', username: 'alice', name: 'Alice', role: 'member' } as any,
    });
  });

  it('does not render or fetch on desktop viewports or for guests', () => {
    mockMatchMedia(false);
    const getSpy = vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [] });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { unmount } = render(
      <MemoryRouter>
        <QueryClientProvider client={qc}><MobileOnlineFollowingButton /></QueryClientProvider>
      </MemoryRouter>
    );
    expect(screen.queryByTestId('mobile-online-following-btn')).not.toBeInTheDocument();
    expect(getSpy).not.toHaveBeenCalled();
    unmount();

    mockMatchMedia(true);
    useAuthStore.setState({ isAuthenticated: false, user: null });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}><MobileOnlineFollowingButton /></QueryClientProvider>
      </MemoryRouter>
    );
    expect(screen.queryByTestId('mobile-online-following-btn')).not.toBeInTheDocument();
    expect(getSpy).not.toHaveBeenCalled();
  });

  it('fetches online list, updates live count, opens native dialog with full list (>6), and closes on user click', async () => {
    mockMatchMedia(true);
    const pool = makeUsers(8);
    const getSpy = vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: pool });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}><MobileOnlineFollowingButton /></QueryClientProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/follows/online'));
    const btn = screen.getByTestId('mobile-online-following-btn');
    await waitFor(() => expect(btn).toHaveTextContent('8'));

    // Live presence update
    act(() => {
      usePresenceStore.getState().markUserOnline({
        id: 'u-9', username: 'user9', name: 'User 9', icon_url: null, connected_at: new Date().toISOString(),
      });
    });
    expect(btn).toHaveTextContent('9');

    act(() => { usePresenceStore.getState().markUserOffline('u-1'); });
    expect(btn).toHaveTextContent('8');

    fireEvent.click(btn);
    const dialog = document.querySelector('dialog') as HTMLDialogElement;
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAttribute('closedby', 'any');
    expect(dialog).not.toHaveAttribute('role', 'dialog');
    expect(dialog).not.toHaveAttribute('aria-modal');

    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(8);
    expect(screen.getByRole('link', { name: /@user9/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /@user9/i }));
    await waitFor(() => expect(dialog).not.toHaveAttribute('open'));
  });

  it('handles empty state, error retry, and Safari light-dismiss pointer fallback', async () => {
    mockMatchMedia(true);
    const getSpy = vi.spyOn(ApiClient, 'get')
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ success: true, data: [] });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}><MobileOnlineFollowingButton /></QueryClientProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(getSpy).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByTestId('mobile-online-following-btn'));
    expect(await screen.findByText(/No se pudo cargar la lista/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Reintentar/i }));
    expect(await screen.findByText(/Ningún oomfie de los que sigues está conectado ahora/i)).toBeInTheDocument();

    // Test light-dismiss fallback when closedBy is missing (jsdom lacks PointerEvent, so dispatch MouseEvent with pointerdown/pointerup)
    const dialog = document.querySelector('dialog') as HTMLDialogElement;
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      top: 100, bottom: 400, left: 40, right: 360, width: 320, height: 300, x: 40, y: 100, toJSON: () => {},
    });
    // Press/release inside dialog should NOT close
    act(() => {
      dialog.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 120, clientY: 200 }));
      dialog.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 120, clientY: 200 }));
    });
    expect(dialog).toHaveAttribute('open');
    // Press/release outside dialog bounds closes it
    act(() => {
      dialog.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }));
      dialog.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 10, clientY: 10 }));
    });
    await waitFor(() => expect(dialog).not.toHaveAttribute('open'));
  });
});
