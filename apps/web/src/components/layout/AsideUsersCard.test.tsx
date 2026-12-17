import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { PublicUser } from '@oomfy/shared';
import { Aside } from './Aside.js';
import { AsideUsersCard } from './AsideUsersCard.js';
import { ApiClient } from '../../services/api.js';
import { useAuthStore } from '../../stores/authStore.js';
import { usePresenceStore } from '../../stores/presenceStore.js';
import { useRadioStore } from '../../stores/radioStore.js';
import { userIdentityMap } from '../../models/UserIdentityMap.js';

function makeUser(idx: number, extra: Partial<PublicUser> = {}): PublicUser {
  return {
    id: `u-sug-${idx}`,
    username: `user_${idx}`,
    name: `User ${idx}`,
    role: 'member',
    bio: null,
    location: null,
    link: null,
    created_at: new Date().toISOString(),
    icon_url: null,
    banner_url: null,
    follower_count: 10,
    followed_count: 5,
    publication_count: 3,
    is_following: false,
    ...extra,
  };
}

describe('AsideUsersCard (Top 2 recommended users)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    userIdentityMap.clear();
    usePresenceStore.getState().clear();
    useRadioStore.getState().resetAll();
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u-viewer', username: 'alice', name: 'Alice', role: 'member' } as any,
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

  it('renders at most 2 suggested users even when more are passed, with social context hints', () => {
    const members = [
      makeUser(1, { follows_you: true, mutual_connections_count: 2 }),
      makeUser(2, { mutual_connections_count: 3 }),
      makeUser(3, { follows_you: true }),
      makeUser(4),
    ];

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <AsideUsersCard suggestedMembers={members} isAuthenticated />
        </QueryClientProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('User 1')).toBeInTheDocument();
    expect(screen.getByText('User 2')).toBeInTheDocument();
    expect(screen.queryByText('User 3')).not.toBeInTheDocument();
    expect(screen.queryByText('User 4')).not.toBeInTheDocument();
    expect(screen.getByText('Te sigue · 2 en común')).toBeInTheDocument();
    expect(screen.getByText('3 en común')).toBeInTheDocument();
  });

  it('renders empty state when there are no recommendations', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <AsideUsersCard suggestedMembers={[]} isAuthenticated />
        </QueryClientProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('No hay nuevas recomendaciones por ahora.')).toBeInTheDocument();
  });

  it('requests /aux/suggested-members?limit=2 in Aside and displays only 2 items', async () => {
    const getSpy = vi.spyOn(ApiClient, 'get').mockImplementation(async (path: string) => {
      if (path.startsWith('/aux/suggested-members')) {
        return {
          success: true,
          data: [makeUser(1, { follows_you: true }), makeUser(2), makeUser(3)],
        };
      }
      if (path.startsWith('/publications/highlights/weekly')) {
        return { success: true, data: null };
      }
      return { success: true, data: [] };
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <Aside />
        </QueryClientProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/aux/suggested-members?limit=2'));
    expect(await screen.findByText('User 1')).toBeInTheDocument();
    expect(screen.getByText('User 2')).toBeInTheDocument();
    expect(screen.queryByText('User 3')).not.toBeInTheDocument();
    expect(screen.getByText('Te sigue')).toBeInTheDocument();
  });
});
