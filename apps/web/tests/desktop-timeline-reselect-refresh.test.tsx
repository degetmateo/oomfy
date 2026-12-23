import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DesktopHomeView } from '../src/interfaces/desktop/views/DesktopHomeView.js';
import { DESKTOP_TIMELINE_REFRESH_COOLDOWN_MS } from '../src/hooks/useHomeFeedViewModel.js';
import { ApiClient } from '../src/services/api.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { usePresenceStore } from '../src/stores/presenceStore.js';

describe('Desktop timeline tab re-press refresh with cooldown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T12:00:00Z'));
    window.localStorage.clear();
    usePresenceStore.getState().clear();
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u-me', username: 'alice', name: 'Alice', role: 'member' } as any,
    });
    window.scrollTo = vi.fn() as any;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('min-width: 1024px') || query.includes('min-width: 768px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function flushMicrotasks() {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  it('omits header refresh button, refetches active tab on re-press respecting cooldown, and tracks tabs independently', async () => {
    const getSpy = vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/follows/online') return { success: true, data: [] } as any;
      if (url === '/topics/me') return { success: true, data: { topics: [], onboarded: true } } as any;
      return { success: true, data: [], next_cursor: null } as any;
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter initialEntries={['/']}>
        <QueryClientProvider client={qc}>
          <DesktopHomeView />
        </QueryClientProvider>
      </MemoryRouter>
    );

    await flushMicrotasks();
    expect(screen.queryByRole('button', { name: 'Actualizar contenido' })).not.toBeInTheDocument();

    const forYouTab = screen.getByRole('tab', { name: 'Para ti' });
    const globalTab = screen.getByRole('tab', { name: 'Global' });
    expect(forYouTab).toHaveAttribute('aria-selected', 'true');

    const countForYouCalls = () =>
      getSpy.mock.calls.filter(([u]) => String(u).startsWith('/timeline/for-you')).length;
    const countGlobalCalls = () =>
      getSpy.mock.calls.filter(([u]) => String(u).startsWith('/publications?')).length;

    const initialForYou = countForYouCalls();

    // First re-press triggers scroll-to-top + refetch
    fireEvent.click(forYouTab);
    await flushMicrotasks();
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(countForYouCalls()).toBe(initialForYou + 1);

    // Rapid second re-press within cooldown scrolls to top but does NOT refetch
    (window.scrollTo as ReturnType<typeof vi.fn>).mockClear();
    fireEvent.click(forYouTab);
    await flushMicrotasks();
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(countForYouCalls()).toBe(initialForYou + 1);

    // After cooldown elapses, re-press refetches again
    act(() => {
      vi.advanceTimersByTime(DESKTOP_TIMELINE_REFRESH_COOLDOWN_MS);
    });
    fireEvent.click(forYouTab);
    await flushMicrotasks();
    expect(countForYouCalls()).toBe(initialForYou + 2);

    // Switching to Global tab tracks its own cooldown independently
    fireEvent.click(globalTab);
    await flushMicrotasks();
    const initialGlobal = countGlobalCalls();
    expect(globalTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(globalTab);
    await flushMicrotasks();
    expect(countGlobalCalls()).toBe(initialGlobal + 1);

    fireEvent.click(globalTab);
    await flushMicrotasks();
    expect(countGlobalCalls()).toBe(initialGlobal + 1);
  });
});
