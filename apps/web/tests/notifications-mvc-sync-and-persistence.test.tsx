import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, renderHook, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Notification, Publication } from '@oomfy/shared';
import { NotificationsView } from '../src/views/NotificationsView.js';
import { PersistentViewHost } from '../src/components/layout/PersistentViewHost.js';
import { NotificationController } from '../src/controllers/NotificationController.js';
import { notificationIdentityMap } from '../src/models/NotificationIdentityMap.js';
import { hydratePersistedQuery } from '../src/services/localPersistenceHelpers.js';
import { useNavBadges } from '../src/hooks/useNavBadges.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { RouteScrollStore } from '../src/stores/routeScrollStore.js';
import { ApiClient } from '../src/services/api.js';

const alice = { id: 'u-alice', username: 'alice', name: 'Alice', role: 'member' as const, icon_url: null, banner_url: null };
const bob = { id: 'u-bob', username: 'bob', name: 'Bob', role: 'member' as const, icon_url: null, banner_url: null };

function makePub(id: string, content = 'Post'): Publication {
  return {
    id, author: alice, type: 'default', content, created_at: '2026-12-18T12:00:00.000Z',
    parent_publication_id: null, root_publication_id: null, images: [], embeds: [],
    upvotes_count: 1, shares_count: 0, quotes_count: 0, comments_count: 0,
  };
}

function makeNotif(overrides: Partial<Notification> & { id: string }): Notification {
  return {
    recipient_id: 'u-me',
    sender: alice,
    type: 'follow',
    target_publication_id: null,
    status: 'seen',
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('Notification MVC Sync, Deduplication & Persistence (Hito 94)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    notificationIdentityMap.clear();
    (NotificationController as any).resetForTests?.();
    RouteScrollStore.clear();
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u-me', username: 'me', name: 'Me', role: 'member' } as any,
      token: 'tok',
      isLoading: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps realtime notification received during in-flight older GET across leaving and returning to NotificationsView', async () => {
    const oldNotif = makeNotif({
      id: 'n-old',
      sender: { ...alice, username: 'old_user', name: 'Old User' },
      created_at: new Date(Date.now() - 60_000).toISOString(),
      status: 'seen',
    });
    const rtNotif = makeNotif({
      id: 'n-rt',
      sender: { ...bob, username: 'rt_user', name: 'RT User' },
      created_at: new Date(Date.now() + 5_000).toISOString(),
      status: 'pending',
    });

    const firstFetch = deferred<any>();
    vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);
    vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url.startsWith('/notifications')) return firstFetch.promise;
      return { success: true, data: [] } as any;
    });

    const NavBar: React.FC = () => {
      const navigate = useNavigate();
      return (
        <div>
          <button onClick={() => navigate('/notifications')}>Go Notifs</button>
          <button onClick={() => navigate('/')}>Go Home</button>
        </div>
      );
    };

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/notifications']}>
          <NavBar />
          <Routes>
            <Route element={<PersistentViewHost isChatsRoute={false} />}>
              <Route path="/" element={<div>Home</div>} />
              <Route path="/notifications" element={<NotificationsView />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Realtime notification arrives while initial GET is still in flight
    act(() => {
      NotificationController.receiveRealtimeNotification(rtNotif, qc);
    });
    expect(await screen.findByText(/@rt_user/i)).toBeInTheDocument();

    // Older initial GET resolves without n-rt
    await act(async () => {
      firstFetch.resolve({ success: true, data: { notifications: [oldNotif], pendingCount: 0, hasMore: false, nextCursor: null } });
      await firstFetch.promise;
    });

    expect(await screen.findByText(/@old_user/i)).toBeInTheDocument();
    expect(screen.getByText(/@rt_user/i)).toBeInTheDocument();

    // Navigate away and return to NotificationsView
    fireEvent.click(screen.getByText('Go Home'));
    fireEvent.click(screen.getByText('Go Notifs'));

    expect(await screen.findByText(/@rt_user/i)).toBeInTheDocument();
    expect(screen.getByText(/@old_user/i)).toBeInTheDocument();
  });

  it('preserves client:sync missed_notifications when query cache already holds older pages', async () => {
    const oldNotif = makeNotif({
      id: 'n-cached-old',
      sender: { ...alice, username: 'cached_old', name: 'Cached Old' },
      created_at: new Date(Date.now() - 120_000).toISOString(),
    });
    const missedNotif = makeNotif({
      id: 'n-missed',
      sender: { ...bob, username: 'missed_user', name: 'Missed User' },
      created_at: new Date().toISOString(),
      status: 'pending',
    });

    vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: { notifications: [oldNotif], pendingCount: 0, hasMore: false, nextCursor: null },
    } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(['notifications-infinite-list'], {
      pages: [{ success: true, data: { notifications: [oldNotif], pendingCount: 0, hasMore: false, nextCursor: null } }],
      pageParams: [''],
    });

    act(() => {
      (NotificationController as any).reconcileClientSync(
        { serverTime: Date.now(), unread_notifications_count: 1, unread_messages_count: 0, missed_notifications: [missedNotif], missed_messages: {}, rejoined_chats: [] },
        qc
      );
    });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/notifications']}>
          <NotificationsView />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText(/@missed_user/i)).toBeInTheDocument();
    expect(screen.getByText(/@cached_old/i)).toBeInTheDocument();
  });

  it('does not let stale IndexedDB hydration overwrite newer realtime notifications or pendingCount', () => {
    const qc = new QueryClient();
    const rtNotif = makeNotif({
      id: 'n-fresh-rt',
      sender: { ...bob, username: 'fresh_rt' },
      created_at: '2026-12-18T20:00:00.000Z',
      status: 'pending',
    });
    const staleNotif = makeNotif({
      id: 'n-stale-idb',
      sender: { ...alice, username: 'stale_idb' },
      created_at: '2026-12-18T19:00:00.000Z',
      status: 'seen',
    });

    NotificationController.receiveRealtimeNotification(rtNotif, qc);
    expect(notificationIdentityMap.getPendingCount()).toBe(1);

    hydratePersistedQuery(
      qc,
      ['notifications-infinite-list'],
      { pages: [{ success: true, data: { notifications: [staleNotif], pendingCount: 5, hasMore: false, nextCursor: null } }], pageParams: [''] },
      Date.now() - 600_000
    );

    const list = notificationIdentityMap.getNotifications();
    expect(list.map((n) => n.id)).toEqual(['n-fresh-rt', 'n-stale-idb']);
    expect(notificationIdentityMap.getPendingCount()).toBe(1);

    const cached = qc.getQueryData(['notifications-infinite-list']) as any;
    expect(cached.pages[0].data.notifications.map((n: Notification) => n.id)).toEqual(['n-fresh-rt', 'n-stale-idb']);
  });

  it('deduplicates grouped upvote/share notifications across realtime + paginated fetches and keeps richer target_publication', async () => {
    const qc = new QueryClient();
    const pub = makePub('pub-g1', 'Publicación popular');
    const rtGrouped = makeNotif({
      id: 'g-rt-1',
      type: 'upvote',
      target_publication_id: 'pub-g1',
      target_publication: pub,
      actors: [alice, bob],
      actors_count: 2,
      created_at: '2026-12-18T20:01:00.000Z',
      status: 'pending',
    });
    NotificationController.receiveRealtimeNotification(rtGrouped, qc);

    const page1Grouped = makeNotif({
      id: 'g-db-1',
      type: 'upvote',
      target_publication_id: 'pub-g1',
      target_publication: undefined,
      actors: [alice, bob],
      actors_count: 3,
      created_at: '2026-12-18T20:02:00.000Z',
      status: 'pending',
    });
    const olderFollow = makeNotif({
      id: 'f-1',
      type: 'follow',
      created_at: '2026-12-18T19:00:00.000Z',
      status: 'seen',
    });

    vi.spyOn(ApiClient, 'get')
      .mockResolvedValueOnce({ success: true, data: { notifications: [page1Grouped, olderFollow], pendingCount: 1, hasMore: true, nextCursor: 'f-1' } } as any)
      .mockResolvedValueOnce({ success: true, data: { notifications: [olderFollow, makeNotif({ id: 'f-2', created_at: '2026-12-18T18:00:00.000Z' })], pendingCount: 1, hasMore: false, nextCursor: null } } as any);

    await NotificationController.fetchPage(undefined, qc);
    await NotificationController.fetchPage('f-1', qc);

    const list = notificationIdentityMap.getNotifications();
    expect(list.map((n) => n.id)).toEqual(['g-db-1', 'f-1', 'f-2']);
    expect(list[0].actors_count).toBe(3);
    expect(list[0].target_publication?.content).toBe('Publicación popular');
  });

  it('prevents stale in-flight fetches from reverting markAllAsRead and fixes falsy-0 badge in useNavBadges', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const slowCount = deferred<{ success: boolean; count: number }>();
    const slowPage = deferred<any>();

    vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);
    vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/notifications/unread-count') return slowCount.promise;
      if (url.startsWith('/notifications?')) return slowPage.promise;
      return { success: true, count: 0 } as any;
    });

    const countPromise = NotificationController.fetchPendingCount(qc);
    const pagePromise = NotificationController.fetchPage(undefined, qc);

    await NotificationController.markAllAsRead(qc);
    expect(notificationIdentityMap.getPendingCount()).toBe(0);

    slowCount.resolve({ success: true, count: 4 });
    slowPage.resolve({
      success: true,
      data: {
        notifications: [makeNotif({ id: 'n-race', status: 'pending', created_at: new Date(Date.now() - 5_000).toISOString() })],
        pendingCount: 4,
        hasMore: false,
        nextCursor: null,
      },
    });
    await Promise.all([countPromise, pagePromise]);

    expect(notificationIdentityMap.getPendingCount()).toBe(0);
    expect(notificationIdentityMap.getNotifications()[0].status).toBe('seen');

    // Even if React Query cache has stale count: 4, authoritative 0 wins in useNavBadges
    qc.setQueryData(['notifications-unread-count'], { success: true, count: 4 });
    const { result } = renderHook(() => useNavBadges(), {
      wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(result.current.pendingNotifs).toBe(0));
  });

  it('reconciles authoritative page-1 deletions without dropping brand-new realtime notifications', async () => {
    const qc = new QueryClient();
    const now = Date.now();
    const oldUnliked = makeNotif({
      id: 'n-unliked',
      type: 'upvote',
      target_publication_id: 'pub-unliked',
      created_at: new Date(now - 60_000).toISOString(),
      status: 'seen',
    });
    const oldKept = makeNotif({
      id: 'n-kept',
      type: 'follow',
      created_at: new Date(now - 90_000).toISOString(),
      status: 'seen',
    });
    const brandNewRt = makeNotif({
      id: 'n-brand-new',
      type: 'follow',
      created_at: new Date(now + 1_000).toISOString(),
      status: 'pending',
    });

    notificationIdentityMap.ingestPage([oldUnliked, oldKept], 0, false, now - 30_000, { isAuthoritative: true } as any);
    NotificationController.receiveRealtimeNotification(brandNewRt, qc);

    vi.spyOn(ApiClient, 'get').mockResolvedValueOnce({
      success: true,
      data: { notifications: [oldKept], pendingCount: 1, hasMore: false, nextCursor: null },
    } as any);

    await NotificationController.fetchPage(undefined, qc);
    const ids = notificationIdentityMap.getNotifications().map((n) => n.id);
    expect(ids).toContain('n-brand-new');
    expect(ids).toContain('n-kept');
    expect(ids).not.toContain('n-unliked');
  });
});
