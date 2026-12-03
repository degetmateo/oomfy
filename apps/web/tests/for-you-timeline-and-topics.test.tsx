import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Publication } from '@oomfy/shared';
import { HomeView } from '../src/views/HomeView.js';
import {
  HOME_TIMELINE_LEGACY_STORAGE_KEY,
  HOME_TIMELINE_STORAGE_KEY,
} from '../src/components/publication/HomeTimelineTabs.js';
import { useCursorFeed } from '../src/hooks/useCursorFeed.js';
import { insertOptimisticPublication } from '../src/controllers/optimisticPublicationCache.js';
import { publicationIdentityMap } from '../src/models/PublicationIdentityMap.js';
import { ApiClient } from '../src/services/api.js';
import { useAuthStore } from '../src/stores/authStore.js';

const sampleAuthor = { id: 'u1', username: 'alice', name: 'Alice', role: 'member' as const, icon_url: null, banner_url: null };

const ForYouHarness: React.FC = () => {
  const { posts, fetchNextPage, hasNextPage } = useCursorFeed({
    queryKey: ['feed', 'foryou'],
    limit: 2,
    buildUrl: (cursor) => `/timeline/for-you?limit=2${cursor ? `&cursor=${cursor}` : ''}`,
  });
  return (
    <div>
      {posts.map((p) => <div key={p.id}>{p.content}</div>)}
      {hasNextPage && <button onClick={() => fetchNextPage()}>Cargar más</button>}
    </div>
  );
};

describe('ForYou Timeline Migration, Onboarding & Cache Isolation', () => {
  let client: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    publicationIdentityMap.clear();
    useAuthStore.setState({ isAuthenticated: true, user: sampleAuthor as any });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  it('clears legacy saved timeline selection and defaults users to Para ti, then persists new choices', async () => {
    window.localStorage.setItem(HOME_TIMELINE_LEGACY_STORAGE_KEY, 'global');
    vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/topics') return { success: true, data: [] } as any;
      if (url === '/topics/me') return { success: true, data: { topics: [], onboarded: true } } as any;
      return { success: true, data: [], next_cursor: null } as any;
    });

    const { unmount } = render(<MemoryRouter><QueryClientProvider client={client}><HomeView /></QueryClientProvider></MemoryRouter>);

    expect(screen.getByRole('tab', { name: /Para ti/i })).toHaveAttribute('aria-selected', 'true');
    expect(window.localStorage.getItem(HOME_TIMELINE_LEGACY_STORAGE_KEY)).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /Global/i }));
    expect(window.localStorage.getItem(HOME_TIMELINE_STORAGE_KEY)).toBe('global');

    unmount();
    render(<MemoryRouter><QueryClientProvider client={client}><HomeView /></QueryClientProvider></MemoryRouter>);
    expect(screen.getByRole('tab', { name: /Global/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('renders TopicOnboardingCard requiring 3-5 topics, submits PUT /topics/me/interests, and invalidates foryou feed', async () => {
    vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/topics') {
        return {
          success: true,
          data: [
            { id: 't1', slug: 'gaming', name: 'Gaming', is_active: true },
            { id: 't2', slug: 'anime', name: 'Anime', is_active: true },
            { id: 't3', slug: 'musica', name: 'Música', is_active: true },
            { id: 't4', slug: 'retro', name: 'Retro', is_active: true },
          ],
        } as any;
      }
      if (url === '/topics/me') return { success: true, data: { topics: [], onboarded: false } } as any;
      return { success: true, data: [], next_cursor: null } as any;
    });
    const putSpy = vi.spyOn(ApiClient, 'put').mockResolvedValue({
      success: true,
      data: {
        onboarded: true,
        topics: [
          { topic_id: 't1', topic_slug: 'gaming', score: 5, last_interaction_at: new Date().toISOString() },
          { topic_id: 't2', topic_slug: 'anime', score: 5, last_interaction_at: new Date().toISOString() },
          { topic_id: 't3', topic_slug: 'musica', score: 5, last_interaction_at: new Date().toISOString() },
        ],
      },
    } as any);
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');

    render(<MemoryRouter><QueryClientProvider client={client}><HomeView /></QueryClientProvider></MemoryRouter>);

    await waitFor(() => expect(screen.getByText(/Personaliza tu feed Para ti/i)).toBeInTheDocument());
    const saveBtn = screen.getByRole('button', { name: /Guardar intereses/i });
    expect(saveBtn).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /#Gaming/i }));
    fireEvent.click(screen.getByRole('button', { name: /#Anime/i }));
    expect(saveBtn).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /#Música/i }));
    expect(saveBtn).toBeEnabled();

    fireEvent.click(saveBtn);
    await waitFor(() => expect(putSpy).toHaveBeenCalledWith('/topics/me/interests', { topic_slugs: ['gaming', 'anime', 'musica'] }));
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['feed', 'foryou'] }));
  });

  it('paginates using next_cursor without leaking global placeholder posts or prepending own posts to foryou', async () => {
    const globalCached: Publication = {
      id: 'g-cached-1', author: sampleAuthor, type: 'default', content: 'Global cached post',
      created_at: new Date().toISOString(), parent_publication_id: null, root_publication_id: null,
      upvotes_count: 0, shares_count: 0, quotes_count: 0, comments_count: 0,
    };
    publicationIdentityMap.ingest([globalCached], Date.now());

    const getSpy = vi.spyOn(ApiClient, 'get')
      .mockResolvedValueOnce({
        success: true,
        data: [{ id: 'fy-1', author: sampleAuthor, type: 'default', content: 'ForYou 1' }, { id: 'fy-2', author: sampleAuthor, type: 'default', content: 'ForYou 2' }],
        next_cursor: 'cursor-page-2',
      } as any)
      .mockResolvedValueOnce({
        success: true,
        data: [{ id: 'fy-3', author: sampleAuthor, type: 'default', content: 'ForYou 3' }],
        next_cursor: null,
      } as any);

    render(<QueryClientProvider client={client}><ForYouHarness /></QueryClientProvider>);
    expect(screen.queryByText('Global cached post')).not.toBeInTheDocument();

    await waitFor(() => expect(screen.getByText('ForYou 1')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Cargar más'));
    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/timeline/for-you?limit=2&cursor=cursor-page-2'));
    await waitFor(() => expect(screen.getByText('ForYou 3')).toBeInTheDocument());

    client.setQueryData(['feed', 'global'], { pages: [{ success: true, data: [] }], pageParams: [null] });
    const ownPost: Publication = { ...globalCached, id: 'own-new-1', content: 'Mi post nuevo' };
    insertOptimisticPublication(client, ownPost);

    const fyData: any = client.getQueryData(['feed', 'foryou']);
    const globalData: any = client.getQueryData(['feed', 'global']);
    expect(fyData.pages.flatMap((p: any) => p.data.map((x: any) => x.id))).not.toContain('own-new-1');
    expect(globalData.pages[0].data.map((x: any) => x.id)).toContain('own-new-1');
  });
});
