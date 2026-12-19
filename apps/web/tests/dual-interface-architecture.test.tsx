import React from 'react';
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { App } from '../src/App.js';
import { loadDesktopApp, loadMobileApp, resolveInterfaceMode } from '../src/interfaces/core/interfaceMode.js';
import { ApiClient } from '../src/services/api.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useUIStore } from '../src/stores/uiStore.js';
import { publicationIdentityMap } from '../src/models/PublicationIdentityMap.js';
import { userIdentityMap } from '../src/models/UserIdentityMap.js';

interface MockMediaController {
  setWidth: (width: number) => void;
  cleanup: () => void;
}

function installResponsiveMatchMedia(initialWidth: number): MockMediaController {
  let width = initialWidth;
  const listeners = new Map<string, Set<(e: MediaQueryListEvent) => void>>();

  const matchesQuery = (query: string): boolean => {
    const maxMatch = query.match(/max-width:\s*(\d+)px/);
    if (maxMatch) return width <= Number(maxMatch[1]);
    const minMatch = query.match(/min-width:\s*(\d+)px/);
    if (minMatch) return width >= Number(minMatch[1]);
    return false;
  };

  const origMatchMedia = window.matchMedia;
  window.matchMedia = vi.fn().mockImplementation((query: string) => {
    if (!listeners.has(query)) listeners.set(query, new Set());
    return {
      get matches() {
        return matchesQuery(query);
      },
      media: query,
      onchange: null,
      addEventListener: (_ev: string, cb: (e: MediaQueryListEvent) => void) => {
        listeners.get(query)!.add(cb);
      },
      removeEventListener: (_ev: string, cb: (e: MediaQueryListEvent) => void) => {
        listeners.get(query)!.delete(cb);
      },
      addListener: (cb: (e: MediaQueryListEvent) => void) => {
        listeners.get(query)!.add(cb);
      },
      removeListener: (cb: (e: MediaQueryListEvent) => void) => {
        listeners.get(query)!.delete(cb);
      },
      dispatchEvent: vi.fn(),
    };
  }) as unknown as typeof window.matchMedia;

  return {
    setWidth: (nextWidth: number) => {
      width = nextWidth;
      for (const [query, set] of listeners.entries()) {
        const event = { matches: matchesQuery(query), media: query } as MediaQueryListEvent;
        for (const cb of set) cb(event);
      }
    },
    cleanup: () => {
      window.matchMedia = origMatchMedia;
    },
  };
}

const alice = {
  id: 'u-alice',
  username: 'alice',
  name: 'Alice',
  role: 'member' as const,
  terms_accepted: true,
  icon_url: null,
  banner_url: null,
  follower_count: 10,
  followed_count: 5,
  publication_count: 2,
};

const samplePost = {
  id: 'post-shared-1',
  author: alice,
  type: 'default' as const,
  content: 'Publicación persistida entre interfaces',
  created_at: new Date().toISOString(),
  parent_publication_id: null,
  root_publication_id: null,
  images: [],
  embeds: [],
  upvotes_count: 3,
  shares_count: 0,
  quotes_count: 0,
  comments_count: 0,
};

describe('Dual Root Interfaces (Desktop vs Mobile)', () => {
  beforeAll(async () => {
    await Promise.all([loadDesktopApp(), loadMobileApp()]);
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');
    publicationIdentityMap.clear();
    userIdentityMap.clear();
    document.documentElement.removeAttribute('data-interface');
    document.body.classList.remove('keyboard-open', 'mobile-chat-room-open');
    document.documentElement.classList.remove('mobile-chat-room-open');
    useUIStore.setState({
      isPostModalOpen: false,
      quotedPublication: null,
      isMobileDrawerOpen: false,
      isMobileChatRoomOpen: false,
    });
    useAuthStore.setState({
      user: alice,
      token: 'tok-1',
      isAuthenticated: true,
      isLoading: false,
    });
    vi.spyOn(ApiClient, 'refreshAccessToken').mockResolvedValue('tok-1');
    vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/members/me') return { success: true, data: alice } as any;
      if (url === '/topics/me') return { success: true, data: { topics: [], onboarded: true } } as any;
      if (url.startsWith('/timeline/for-you')) return { success: true, data: [samplePost], next_cursor: null } as any;
      if (url.startsWith('/follows/online')) return { success: true, data: [] } as any;
      if (url.startsWith('/radios')) return { success: true, data: [], serverTime: Date.now() } as any;
      return { success: true, data: [], count: 0 } as any;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults safely to desktop when window.matchMedia is unavailable', () => {
    const origMatchMedia = window.matchMedia;
    (window as { matchMedia?: typeof window.matchMedia }).matchMedia = undefined;
    try {
      expect(resolveInterfaceMode()).toBe('desktop');
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });

  it('mounts only Desktop shell, Navbar, Aside, and inline composer at >= 1024px', async () => {
    const media = installResponsiveMatchMedia(1280);
    try {
      const { container } = render(<App />);
      await waitFor(() => expect(container.querySelector('[data-interface="desktop"]')).toBeInTheDocument());

      expect(document.documentElement.dataset.interface).toBe('desktop');
      expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeInTheDocument();
      expect(screen.getByLabelText('Miembros y búsqueda')).toBeInTheDocument();
      expect(screen.getByPlaceholderText(/¿Qué estás pensando/i)).toBeInTheDocument();

      expect(screen.queryByRole('navigation', { name: 'Navegación móvil' })).toBeNull();
      expect(container.querySelector('#mobile-nav-drawer')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Nueva publicación' })).toBeNull();
      expect(screen.queryByTestId('mobile-drawer-trigger')).toBeNull();
    } finally {
      media.cleanup();
    }
  });

  it('keeps Desktop interface with Navbar and Conectados button without Aside in compact desktop (768px-1023px)', async () => {
    const media = installResponsiveMatchMedia(840);
    try {
      const { container } = render(<App />);
      await waitFor(() => expect(container.querySelector('[data-interface="desktop"]')).toBeInTheDocument());

      expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toBeInTheDocument();
      expect(screen.queryByLabelText('Miembros y búsqueda')).toBeNull();
      expect(screen.getByTestId('mobile-online-following-btn')).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Navegación móvil' })).toBeNull();
    } finally {
      media.cleanup();
    }
  });

  it('mounts only Mobile shell, bottom nav, drawer, FAB, and drawer trigger at < 768px', async () => {
    const media = installResponsiveMatchMedia(390);
    try {
      const { container } = render(<App />);
      await waitFor(() => expect(container.querySelector('[data-interface="mobile"]')).toBeInTheDocument());

      expect(document.documentElement.dataset.interface).toBe('mobile');
      expect(screen.getByRole('navigation', { name: 'Navegación móvil' })).toBeInTheDocument();
      expect(container.querySelector('#mobile-nav-drawer')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Nueva publicación' })).toBeInTheDocument();
      expect(screen.getByTestId('mobile-drawer-trigger')).toBeInTheDocument();
      expect(screen.getByTestId('mobile-online-following-btn')).toBeInTheDocument();

      expect(screen.queryByRole('navigation', { name: 'Navegación principal' })).toBeNull();
      expect(screen.queryByLabelText('Miembros y búsqueda')).toBeNull();
      expect(screen.queryByPlaceholderText(/¿Qué estás pensando/i)).toBeNull();
    } finally {
      media.cleanup();
    }
  });

  it('switches Desktop <-> Mobile live while preserving auth, route, and MVC models, and clears mobile transient state', async () => {
    const media = installResponsiveMatchMedia(1280);
    try {
      const { container } = render(<App />);
      await waitFor(() => expect(container.querySelector('[data-interface="desktop"]')).toBeInTheDocument());

      publicationIdentityMap.ingest([samplePost], Date.now());
      userIdentityMap.ingest([alice], Date.now());

      act(() => {
        media.setWidth(390);
      });
      await waitFor(() => expect(container.querySelector('[data-interface="mobile"]')).toBeInTheDocument());
      expect(document.documentElement.dataset.interface).toBe('mobile');
      expect(window.location.pathname).toBe('/');
      expect(publicationIdentityMap.get('post-shared-1')?.content).toBe('Publicación persistida entre interfaces');
      expect(userIdentityMap.get('alice')?.id).toBe('u-alice');

      act(() => {
        useUIStore.setState({ isMobileDrawerOpen: true, isMobileChatRoomOpen: true });
        document.body.classList.add('keyboard-open', 'mobile-chat-room-open');
        document.documentElement.classList.add('mobile-chat-room-open');
        media.setWidth(1280);
      });

      await waitFor(() => expect(container.querySelector('[data-interface="desktop"]')).toBeInTheDocument());
      expect(document.documentElement.dataset.interface).toBe('desktop');
      expect(useUIStore.getState().isMobileDrawerOpen).toBe(false);
      expect(useUIStore.getState().isMobileChatRoomOpen).toBe(false);
      expect(document.body.classList.contains('keyboard-open')).toBe(false);
      expect(document.body.classList.contains('mobile-chat-room-open')).toBe(false);
      expect(document.documentElement.classList.contains('mobile-chat-room-open')).toBe(false);
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(publicationIdentityMap.get('post-shared-1')?.content).toBe('Publicación persistida entre interfaces');
    } finally {
      media.cleanup();
    }
  });

  it('enforces ProtectedRoute parity for guests on both desktop and mobile', async () => {
    useAuthStore.setState({ user: null, token: null, isAuthenticated: false, isLoading: false });
    vi.spyOn(ApiClient, 'refreshAccessToken').mockResolvedValue(null);

    for (const width of [1280, 390]) {
      window.history.replaceState({}, '', '/settings');
      const media = installResponsiveMatchMedia(width);
      try {
        const { unmount } = render(<App />);
        await waitFor(() => expect(window.location.pathname).toBe('/signin'));
        unmount();
      } finally {
        media.cleanup();
      }
    }
  });
});
