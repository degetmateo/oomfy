import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { Publication, WeeklyTopPublicationResult } from '@oomfy/shared';
import { Aside } from './Aside.js';
import { WeeklyTopPublicationBanner } from './WeeklyTopPublicationBanner.js';
import { ApiClient } from '../../services/api.js';
import { useAuthStore } from '../../stores/authStore.js';
import { usePresenceStore } from '../../stores/presenceStore.js';
import { useRadioStore } from '../../stores/radioStore.js';
import { publicationIdentityMap } from '../../models/PublicationIdentityMap.js';

function setDesktopMatchMedia(isDesktop: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: isDesktop && query.includes('min-width: 1024px'),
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

function makeSamplePublication(overrides: Partial<Publication> = {}): Publication {
  return {
    id: '019e7000-0000-7000-8000-000000000901',
    author: {
      id: '019e7000-0000-7000-8000-000000000902',
      username: 'star_author',
      name: 'Star Author',
      role: 'member',
      icon_url: null,
      banner_url: null,
      badges: ['beta_tester'],
    },
    type: 'default',
    content: 'Esta publicación se volvió tendencia esta semana en oomfy.',
    created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    parent_publication_id: null,
    root_publication_id: null,
    images: [],
    embeds: [],
    upvotes_count: 5,
    comments_count: 2,
    shares_count: 1,
    quotes_count: 3,
    is_upvoted: false,
    is_shared: false,
    is_quoted: false,
    ...overrides,
  };
}

function makeHighlightResult(pub: Publication): WeeklyTopPublicationResult {
  const likes = pub.upvotes_count;
  const comments = pub.comments_count;
  const shares = pub.shares_count;
  const quotes = pub.quotes_count;
  return {
    publication: pub,
    interaction_score: likes + comments * 3 + shares * 4 + quotes * 4,
    breakdown: {
      likes,
      comments,
      shares,
      quotes,
      total_interactions: likes + comments + shares + quotes,
    },
    window_days: 7,
    window_start: new Date(Date.now() - 7 * 86400 * 1000).toISOString(),
    window_end: new Date().toISOString(),
  };
}

describe('WeeklyTopPublicationBanner (desktop right sidebar)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    publicationIdentityMap.clear();
    usePresenceStore.getState().clear();
    useRadioStore.getState().resetAll();
    setDesktopMatchMedia(true);
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u-viewer', username: 'alice', name: 'Alice', role: 'member' } as any,
    });
  });

  it('renders in Aside strictly between Radio Oomfy and A quién seguir', async () => {
    const pub = makeSamplePublication();
    const highlight = makeHighlightResult(pub);

    vi.spyOn(ApiClient, 'get').mockImplementation(async (path: string) => {
      if (path.startsWith('/publications/highlights/weekly')) return { success: true, data: highlight };
      if (path.startsWith('/aux/suggested-members')) {
        return {
          success: true,
          data: [{ id: 'u-sug', username: 'bob', name: 'Bob', role: 'member', icon_url: null, banner_url: null }],
        };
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

    const radioHeading = await screen.findByRole('heading', { name: 'Radio Oomfy' });
    const weeklyHeading = await screen.findByRole('heading', { name: 'Publicación semanal' });
    const suggestedHeading = await screen.findByRole('heading', { name: 'A quién seguir' });

    const radioToWeekly = radioHeading.compareDocumentPosition(weeklyHeading);
    const weeklyToSuggested = weeklyHeading.compareDocumentPosition(suggestedHeading);
    expect(radioToWeekly & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(weeklyToSuggested & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('displays author, content, all 4 interaction metrics without score badge, warning blur, and updates reactively', async () => {
    const pub = makeSamplePublication({
      images: [
        {
          url: 'https://cdn.example.com/photo.webp',
          source: 'cloudinary',
          index: 0,
          type: 'image',
          warning: 'spoiler',
        },
      ],
    });
    const highlight = makeHighlightResult(pub);
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: highlight });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <WeeklyTopPublicationBanner />
        </QueryClientProvider>
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: 'Publicación semanal' })).toBeInTheDocument();
    expect(await screen.findByText('Star Author')).toBeInTheDocument();
    expect(screen.queryByText(/\bpts\b/i)).not.toBeInTheDocument();
    expect(screen.getByText('@star_author')).toBeInTheDocument();
    expect(screen.getByText(/Esta publicación se volvió tendencia/i)).toBeInTheDocument();
    expect(screen.getByText('Spoiler')).toBeInTheDocument();

    // Non-nested links: author link and stretched publication link
    const authorLink = screen.getByRole('link', { name: /Star Author/i });
    expect(authorLink).toHaveAttribute('href', '/star_author');
    expect(authorLink.querySelector('button')).toBeNull();

    const postLink = screen.getByRole('link', { name: /Ver publicación destacada de @star_author/i });
    expect(postLink).toHaveAttribute('href', `/publication/${pub.id}`);
    expect(postLink).toHaveClass('oomfy-card-link');

    // Interaction metrics list
    const metricsList = screen.getByRole('list', { name: 'Interacciones de la publicación' });
    expect(metricsList).toHaveTextContent('2comentarios');
    expect(metricsList).toHaveTextContent('1compartidos');
    expect(metricsList).toHaveTextContent('3citados');
    expect(metricsList).toHaveTextContent('5me gusta');

    // Live reactivity via publicationIdentityMap
    act(() => {
      publicationIdentityMap.patch(pub.id, (prev) => ({
        ...prev,
        upvotes_count: prev.upvotes_count + 1,
        shares_count: prev.shares_count + 1,
      }));
    });

    // +1 like and +1 share update metric counts reactively without displaying points
    expect(screen.queryByText(/\bpts\b/i)).not.toBeInTheDocument();
    expect(metricsList).toHaveTextContent('6me gusta');
    expect(metricsList).toHaveTextContent('2compartidos');
  });

  it('handles empty state and retries cleanly on error', async () => {
    const getSpy = vi
      .spyOn(ApiClient, 'get')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ success: true, data: null });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <WeeklyTopPublicationBanner />
        </QueryClientProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/No se pudo cargar la publicación semanal/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    await waitFor(() => expect(getSpy).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/Todavía no hay publicaciones destacadas esta semana/i)).toBeInTheDocument();
  });

  it('renders nothing and performs zero requests on mobile or when unauthenticated', () => {
    const getSpy = vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: null });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    setDesktopMatchMedia(false);
    const { container: mobileContainer, unmount } = render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <WeeklyTopPublicationBanner />
        </QueryClientProvider>
      </MemoryRouter>
    );
    expect(mobileContainer.firstChild).toBeNull();
    expect(getSpy).not.toHaveBeenCalled();
    unmount();

    setDesktopMatchMedia(true);
    useAuthStore.setState({ isAuthenticated: false, user: null });
    const { container: guestContainer } = render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <WeeklyTopPublicationBanner />
        </QueryClientProvider>
      </MemoryRouter>
    );
    expect(guestContainer.firstChild).toBeNull();
    expect(getSpy).not.toHaveBeenCalled();
  });
});
