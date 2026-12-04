import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HomeView } from '../src/views/HomeView.js';
import { ProfileView } from '../src/views/ProfileView.js';
import { PublicationDetailView } from '../src/views/PublicationDetailView.js';
import { ApiClient } from '../src/services/api.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { userIdentityMap } from '../src/models/UserIdentityMap.js';
import { publicationIdentityMap } from '../src/models/PublicationIdentityMap.js';

describe('Strict Guest Restrictions Across Home, Profile & Publication Detail', () => {
  let client: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    userIdentityMap.clear();
    publicationIdentityMap.clear();
    useAuthStore.setState({ user: null, token: null, isAuthenticated: false, isLoading: false });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  it('HomeView renders auth view for guests and never calls timeline APIs', () => {
    const getSpy = vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: { disable_signups: false, invite_only_signups: false } } as any);
    render(<MemoryRouter><QueryClientProvider client={client}><HomeView /></QueryClientProvider></MemoryRouter>);

    expect(screen.getByText('Iniciar sesión en oomfy')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Para ti/i })).not.toBeInTheDocument();
    const urls = getSpy.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('/timeline') || u.includes('/publications'))).toBe(false);
  });

  it('ProfileView limits guest view to basic profile + 5 posts, hides tabs, and shows signup prompt', async () => {
    const alice = { id: 'u1', username: 'alice', name: 'Alice', role: 'member' as const, badges: ['beta_tester'], bio: 'Hola', icon_url: null, banner_url: null, follower_count: 5, following_count: 2, publication_count: 10 };
    const samplePosts = Array.from({ length: 7 }, (_, i) => ({
      id: `p-${i}`, author: alice, type: 'default', content: `Post limitado ${i}`, created_at: new Date().toISOString(),
      parent_publication_id: null, root_publication_id: null, images: [], embeds: [], upvotes_count: 0, shares_count: 0, quotes_count: 0, comments_count: 0,
    }));

    const getSpy = vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url.startsWith('/members/')) return { success: true, data: alice } as any;
      if (url.startsWith('/publications')) return { success: true, data: samplePosts } as any;
      return { success: true, data: [] } as any;
    });

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/alice']}>
          <Routes><Route path="/:username" element={<ProfileView />} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByText(/¿Querés ver el perfil completo de @alice\? Registrate/i)).toBeInTheDocument());
    expect(screen.queryByText('Respuestas')).not.toBeInTheDocument();
    expect(screen.queryByText('Me gusta')).not.toBeInTheDocument();
    expect(getSpy).toHaveBeenCalledWith('/publications?author_username=alice&type=posts&limit=5');
    expect(screen.getByText('Post limitado 4')).toBeInTheDocument();
    expect(screen.queryByText('Post limitado 5')).not.toBeInTheDocument();
  });

  it('PublicationDetailView shows only basic post for guests without replies or composer', async () => {
    const alice = { id: 'u1', username: 'alice', name: 'Alice', role: 'admin' as const, icon_url: null, banner_url: null };
    const pub = { id: 'pub-99', author: alice, type: 'default', content: 'Solo esta publicación básica', created_at: new Date().toISOString(), parent_publication_id: null, root_publication_id: null, images: [], embeds: [], upvotes_count: 2, shares_count: 0, quotes_count: 0, comments_count: 4 };
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: { publication: pub, ancestors: [], replies: [], guest_limited: true } } as any);

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/publication/pub-99']}>
          <Routes><Route path="/publication/:id" element={<PublicationDetailView />} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByText('Solo esta publicación básica')).toBeInTheDocument());
    expect(screen.getByText(/¿Querés ver las respuestas y participar en esta conversación\? Registrate/i)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Escribe tu respuesta/i)).not.toBeInTheDocument();
  });
});
