import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Publication } from '@oomfy/shared';
import { PersistentViewHost } from '../src/components/layout/PersistentViewHost.js';
import { PublicationCard } from '../src/components/publication/PublicationCard.js';
import { PublicationContentBlocks } from '../src/components/publication/PublicationContentBlocks.js';
import { Aside } from '../src/components/layout/Aside.js';
import { useStableNavigate } from '../src/hooks/useStableNavigate.js';
import { useUIStore } from '../src/stores/uiStore.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { ApiClient } from '../src/services/api.js';
import { RouteScrollStore } from '../src/stores/routeScrollStore.js';

const samplePost: Publication = {
  id: 'post-perf-1',
  author: {
    id: 'u-1',
    username: 'alice',
    name: 'Alice',
    role: 'member',
    icon_url: null,
    banner_url: null,
  },
  type: 'default',
  content: 'Hola rendimiento móvil sin emotes',
  created_at: new Date().toISOString(),
  parent_publication_id: null,
  root_publication_id: null,
  images: [],
  embeds: [],
  upvotes_count: 2,
  shares_count: 1,
  quotes_count: 0,
  comments_count: 0,
};

describe('Mobile Frontend Performance & View Transition Optimizations', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    RouteScrollStore.clear();
    useUIStore.setState({ isMobileDrawerOpen: false, isPostModalOpen: false, quotedPublication: null });
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u-me', username: 'me', name: 'Me', role: 'member', show_online_status: true } as any,
      isLoading: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not re-render PublicationContentBlocks when toggling MobileSideDrawer in uiStore', () => {
    let renderCount = 0;
    const TrackedPost: React.FC<{ post: Publication }> = ({ post }) => {
      renderCount += 1;
      return <PublicationContentBlocks post={post} />;
    };

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <TrackedPost post={samplePost} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const baselineRenders = renderCount;
    expect(baselineRenders).toBe(1);

    act(() => {
      useUIStore.getState().openMobileDrawer();
    });
    act(() => {
      useUIStore.getState().closeMobileDrawer();
    });

    expect(renderCount).toBe(baselineRenders);
  });

  it('skips re-rendering cached inactive views and skips DOM anchor measurement when scrollY is 0', () => {
    let homeRenders = 0;
    const HomeStub: React.FC = () => {
      homeRenders += 1;
      const navigate = useStableNavigate();
      return (
        <div>
          <div data-scroll-anchor="post-1">Home Anchor</div>
          <PublicationCard post={samplePost} />
          <button onClick={() => navigate('/explore')}>To Explore</button>
        </div>
      );
    };
    const ExploreStub: React.FC = () => {
      const navigate = useNavigate();
      return (
        <div>
          <span>Explore Stub</span>
          <button onClick={() => navigate('/notifications')}>To Notifs</button>
        </div>
      );
    };
    const NotifsStub: React.FC = () => <div>Notifs Stub</div>;

    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(0);
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<PersistentViewHost isChatsRoute={false} />}>
              <Route path="/" element={<HomeStub />} />
              <Route path="/explore" element={<ExploreStub />} />
              <Route path="/notifications" element={<NotifsStub />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const anchorEl = container.querySelector('[data-scroll-anchor="post-1"]') as HTMLElement;
    const rectSpy = vi.spyOn(anchorEl, 'getBoundingClientRect');

    expect(homeRenders).toBe(1);

    // Switch / -> /explore (scrollY is 0 -> no DOM getBoundingClientRect calls)
    fireEvent.click(screen.getByText('To Explore'));
    expect(rectSpy).not.toHaveBeenCalled();

    const rendersAfterFirstLeave = homeRenders;

    // Switch /explore -> /notifications: cached '/' stays inactive and does NOT re-render
    fireEvent.click(screen.getByText('To Notifs'));
    expect(homeRenders).toBe(rendersAfterFirstLeave);
  });

  it('does not mount Aside or execute desktop sidebar queries on mobile viewports', () => {
    const origMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as any;

    const getSpy = vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [] } as any);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    try {
      const { container } = render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <Aside />
          </MemoryRouter>
        </QueryClientProvider>
      );

      expect(container.querySelector('aside')).toBeNull();
      expect(getSpy).not.toHaveBeenCalled();
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });
});
