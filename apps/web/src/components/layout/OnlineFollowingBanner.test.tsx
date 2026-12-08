import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import {
  MAX_VISIBLE_ONLINE,
  ONLINE_ROTATION_INTERVAL_MS,
  OnlineFollowingBanner,
} from './OnlineFollowingBanner.js';
import { ApiClient } from '../../services/api.js';
import { useAuthStore } from '../../stores/authStore.js';
import { usePresenceStore } from '../../stores/presenceStore.js';

function makeUsers(count: number) {
  const base = Date.parse('2026-12-08T12:00:00Z');
  return Array.from({ length: count }, (_, idx) => {
    const n = idx + 1;
    return {
      id: `u-${n}`,
      username: `user${n}`,
      name: `User ${n}`,
      icon_url: null,
      // Give oldest index 0..count-1 increasing timestamps so user8 is most recent
      connected_at: new Date(base + n * 1000).toISOString(),
    };
  });
}

describe('OnlineFollowingBanner (desktop right sidebar)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    usePresenceStore.getState().clear();
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u-me', username: 'alice', name: 'Alice', role: 'member' } as any,
    });
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('min-width: 1024px'),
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
  });

  it('shows at most 6 users prioritized by connection order, backfills on disconnect, and rotates periodically', async () => {
    const pool = makeUsers(8);
    const getSpy = vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: pool,
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <OnlineFollowingBanner />
        </QueryClientProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/follows/online'));
    expect(await screen.findByRole('link', { name: /@user8/i })).toBeInTheDocument();

    // Header badge shows full pool count (8), list renders max 6 ordered most-recent first (user8..user3)
    expect(screen.getByText('8')).toBeInTheDocument();
    expect(screen.getByText('Mostrando 6 de 8')).toBeInTheDocument();
    const initialLinks = screen.getAllByRole('link');
    expect(initialLinks).toHaveLength(MAX_VISIBLE_ONLINE);
    expect(initialLinks.map((l) => l.getAttribute('href'))).toEqual([
      '/user8',
      '/user7',
      '/user6',
      '/user5',
      '/user4',
      '/user3',
    ]);
    expect(screen.queryByRole('link', { name: /@user2/i })).not.toBeInTheDocument();

    // Switch to fake timers after query settled to verify periodic rotation and hover pause
    vi.useFakeTimers();

    // Hover pauses rotation
    const section = screen.getByRole('region', { name: 'Seguidos conectados' });
    fireEvent.mouseEnter(section);
    act(() => {
      vi.advanceTimersByTime(ONLINE_ROTATION_INTERVAL_MS);
    });
    expect(screen.queryByRole('link', { name: /@user2/i })).not.toBeInTheDocument();

    // Unhover resumes periodic rotation -> next user (user2) rotates into view
    fireEvent.mouseLeave(section);
    act(() => {
      vi.advanceTimersByTime(ONLINE_ROTATION_INTERVAL_MS);
    });
    expect(screen.getByRole('link', { name: /@user2/i })).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(MAX_VISIBLE_ONLINE);

    // When a visible user disconnects, pool keeps 6 visible and drops badge count to 7
    act(() => {
      usePresenceStore.getState().markUserOffline('u-7');
    });
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(MAX_VISIBLE_ONLINE);
    expect(screen.queryByRole('link', { name: /@user7/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /@user1/i })).toBeInTheDocument();
  });
});
