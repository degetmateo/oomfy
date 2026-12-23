import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Notification, Publication } from '@oomfy/shared';
import { NotificationsView } from '../src/views/NotificationsView.js';
import { InterfaceModeProvider } from '../src/interfaces/core/InterfaceModeContext.js';
import { NotificationController } from '../src/controllers/NotificationController.js';
import { notificationIdentityMap } from '../src/models/NotificationIdentityMap.js';
import { publicationIdentityMap } from '../src/models/PublicationIdentityMap.js';
import { PublicationCacheService } from '../src/services/PublicationCacheService.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { RouteScrollStore } from '../src/stores/routeScrollStore.js';
import { ApiClient } from '../src/services/api.js';

const me = { id: 'u-me', username: 'me_user', name: 'Me User', role: 'member' as const, icon_url: null, banner_url: null };
const alice = { id: 'u-alice', username: 'alice', name: 'Alice', role: 'member' as const, icon_url: null, banner_url: null };

function makePub(overrides: Partial<Publication> & { id: string }): Publication {
  return {
    author: alice,
    type: 'default',
    content: 'Contenido',
    created_at: new Date().toISOString(),
    parent_publication_id: null,
    root_publication_id: null,
    images: [],
    embeds: [],
    upvotes_count: 0,
    shares_count: 0,
    quotes_count: 0,
    comments_count: 0,
    ...overrides,
  };
}

function makeNotif(overrides: Partial<Notification> & { id: string; type: Notification['type'] }): Notification {
  return {
    recipient_id: me.id,
    sender: alice,
    target_publication_id: null,
    status: 'seen',
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

const LocationProbe: React.FC = () => {
  const location = useLocation();
  return <div data-testid="location-probe">{`${location.pathname}${location.search}`}</div>;
};

describe('Notifications subviews (Todas, Citas, Menciones)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    notificationIdentityMap.clear();
    publicationIdentityMap.clear();
    NotificationController.resetForTests();
    RouteScrollStore.clear();
    useAuthStore.setState({
      isAuthenticated: true,
      user: me as any,
      token: 'tok',
      isLoading: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders accessible tablist/tabs/tabpanels without aria-controls and switches tabs with URL sync', async () => {
    const quotePub = makePub({ id: 'pub-q-1', type: 'quote', content: 'Te cité aquí' });
    const mentionPub = makePub({ id: 'pub-m-1', type: 'default', content: 'Hola @me_user!' });

    const getSpy = vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url.includes('filter=quotes')) {
        return {
          success: true,
          data: {
            notifications: [makeNotif({ id: 'n-q-1', type: 'quote', target_publication_id: quotePub.id, target_publication: quotePub })],
            pendingCount: 0,
            hasMore: false,
            nextCursor: null,
          },
        } as any;
      }
      if (url.includes('filter=mentions')) {
        return {
          success: true,
          data: {
            notifications: [makeNotif({ id: 'n-m-1', type: 'mention', target_publication_id: mentionPub.id, target_publication: mentionPub })],
            pendingCount: 0,
            hasMore: false,
            nextCursor: null,
          },
        } as any;
      }
      return {
        success: true,
        data: {
          notifications: [makeNotif({ id: 'n-all-1', type: 'follow' })],
          pendingCount: 0,
          hasMore: false,
          nextCursor: null,
        },
      } as any;
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/notifications']}>
          <LocationProbe />
          <NotificationsView />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const tablist = screen.getByRole('tablist', { name: 'Filtrar notificaciones' });
    expect(tablist).toBeInTheDocument();

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['Todas', 'Citas', 'Menciones']);
    for (const tab of tabs) {
      expect(tab).not.toHaveAttribute('aria-controls');
    }
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    expect(tabs[2]).toHaveAttribute('aria-selected', 'false');

    const panels = screen.getAllByRole('tabpanel', { hidden: true });
    expect(panels).toHaveLength(3);
    expect(panels[0]).not.toHaveAttribute('hidden');
    expect(panels[1]).toHaveAttribute('hidden');
    expect(panels[2]).toHaveAttribute('hidden');
    expect(panels[0]).toHaveAttribute('aria-labelledby', tabs[0].id);
    expect(panels[1]).toHaveAttribute('aria-labelledby', tabs[1].id);
    expect(panels[2]).toHaveAttribute('aria-labelledby', tabs[2].id);

    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/notifications?limit=20'));

    // Arrow keys move focus (selection by activation)
    tabs[0].focus();
    fireEvent.keyDown(tabs[0], { key: 'ArrowRight' });
    expect(tabs[1]).toHaveFocus();
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tabs[1], { key: 'End' });
    expect(tabs[2]).toHaveFocus();
    fireEvent.keyDown(tabs[2], { key: 'Home' });
    expect(tabs[0]).toHaveFocus();

    // Activate Citas
    fireEvent.click(tabs[1]);
    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/notifications?filter=quotes&limit=20'));
    expect(await screen.findByText('Te cité aquí')).toBeInTheDocument();
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/notifications?tab=quotes');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');

    // Activate Menciones
    fireEvent.click(tabs[2]);
    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/notifications?filter=mentions&limit=20'));
    expect(await screen.findByText('@me_user')).toBeInTheDocument();
    expect(screen.getByText(/Hola/)).toBeInTheDocument();
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/notifications?tab=mentions');

    // Back to Todas removes tab query param
    fireEvent.click(tabs[0]);
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/notifications');
    expect(screen.getByTestId('location-probe').textContent).toBe('/notifications');
  });

  it('shows specific empty states for quotes and mentions tabs', async () => {
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: { notifications: [], pendingCount: 0, hasMore: false, nextCursor: null },
    } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/notifications?tab=quotes']}>
          <NotificationsView />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText('Aún no tienes citas.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Menciones' }));
    expect(await screen.findByText('Aún no tienes menciones.')).toBeInTheDocument();
  });

  it('routes realtime notifications to cached filtered queries and removes unmentioned replies on applyThreadUnmention', async () => {
    vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: { notifications: [], pendingCount: 0, hasMore: false, nextCursor: null },
    } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(['notifications-infinite-list', 'quotes'], {
      pages: [{ success: true, data: { notifications: [], pendingCount: 0, hasMore: false, nextCursor: null } }],
      pageParams: [''],
    });
    qc.setQueryData(['notifications-infinite-list', 'mentions'], {
      pages: [{ success: true, data: { notifications: [], pendingCount: 0, hasMore: false, nextCursor: null } }],
      pageParams: [''],
    });

    const quotePub = makePub({ id: 'rt-q', type: 'quote', content: 'Cita en tiempo real' });
    const replyPub = makePub({
      id: 'rt-r',
      type: 'reply',
      root_publication_id: 'thread-root-1',
      content: 'Respuesta acumulada sin @ en cuerpo',
      reply_mentions: [{ id: me.id, username: me.username }],
    });

    act(() => {
      NotificationController.receiveRealtimeNotification(
        makeNotif({ id: 'n-rt-q', type: 'quote', target_publication_id: 'rt-q', target_publication: quotePub, status: 'pending' }),
        qc
      );
      NotificationController.receiveRealtimeNotification(
        makeNotif({ id: 'n-rt-r', type: 'comment', target_publication_id: 'rt-r', target_publication: replyPub, status: 'pending' }),
        qc
      );
      NotificationController.receiveRealtimeNotification(
        makeNotif({ id: 'n-rt-chat', type: 'mention', target_publication_id: null, status: 'pending' }),
        qc
      );
    });

    const quotesData = qc.getQueryData(['notifications-infinite-list', 'quotes']) as any;
    expect(quotesData.pages[0].data.notifications.map((n: Notification) => n.id)).toEqual(['n-rt-q']);

    const mentionsData = qc.getQueryData(['notifications-infinite-list', 'mentions']) as any;
    expect(mentionsData.pages[0].data.notifications.map((n: Notification) => n.id)).toEqual(['n-rt-r']);

    // Unmention removes accumulated reply without @username in body
    act(() => {
      PublicationCacheService.applyThreadUnmention(qc, 'thread-root-1', me.id, me.username);
    });

    const afterUnmention = qc.getQueryData(['notifications-infinite-list', 'mentions']) as any;
    expect(afterUnmention.pages[0].data.notifications).toHaveLength(0);
  });

  it('supports horizontal swipe navigation between tabs in MobileNotificationsView', async () => {
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: { notifications: [], pendingCount: 0, hasMore: false, nextCursor: null },
    } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <InterfaceModeProvider forcedMode="mobile">
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={['/notifications']}>
            <LocationProbe />
            <NotificationsView />
          </MemoryRouter>
        </QueryClientProvider>
      </InterfaceModeProvider>
    );

    const tablist = screen.getByRole('tablist', { name: 'Filtrar notificaciones' });
    const swipeContainer = tablist.parentElement!;
    expect(swipeContainer.className).toContain('touch-pan-y');

    fireEvent.touchStart(swipeContainer, { touches: [{ clientX: 250, clientY: 200 }] });
    fireEvent.touchEnd(swipeContainer, { changedTouches: [{ clientX: 120, clientY: 202 }] });

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Citas' })).toHaveAttribute('aria-selected', 'true');
    });
    expect(screen.getByTestId('location-probe')).toHaveTextContent('/notifications?tab=quotes');
  });
});
