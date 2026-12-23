import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Notification } from '@oomfy/shared';
import { NotificationsView } from '../src/views/NotificationsView.js';
import { PersistentViewHost } from '../src/components/layout/PersistentViewHost.js';
import { NotificationController } from '../src/controllers/NotificationController.js';
import { notificationIdentityMap } from '../src/models/NotificationIdentityMap.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { RouteScrollStore } from '../src/stores/routeScrollStore.js';
import { ApiClient } from '../src/services/api.js';

function makeNotif(id: string, status: 'pending' | 'seen' = 'pending', type: Notification['type'] = 'follow'): Notification {
  return {
    id,
    recipient_id: 'u-me',
    sender: {
      id: `u-${id}`,
      username: `user_${id}`,
      name: `User ${id}`,
      role: 'member',
      icon_url: null,
      banner_url: null,
    },
    type,
    target_publication_id: type === 'comment' ? `pub-${id}` : null,
    status,
    created_at: new Date().toISOString(),
  };
}

describe('NotificationsView Auto-Read & Scroll Anchoring', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    notificationIdentityMap.clear();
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

  it('automatically marks unread notifications as read upon entering NotificationsView and on realtime arrivals', async () => {
    const initialNotifs = [makeNotif('n-1', 'pending'), makeNotif('n-2', 'seen')];
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: { notifications: initialNotifs, pendingCount: 1 },
    } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/notifications']}>
          <NotificationsView />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/notifications/read');
    });
    expect(notificationIdentityMap.getPendingCount()).toBe(0);
    expect(screen.queryByRole('button', { name: 'Leídas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Actualizar contenido' })).not.toBeInTheDocument();

    postSpy.mockClear();

    const rtNotif = makeNotif('n-rt', 'pending');
    act(() => {
      NotificationController.receiveRealtimeNotification(rtNotif, qc);
    });

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/notifications/read');
    });
    expect(notificationIdentityMap.getPendingCount()).toBe(0);
    expect(screen.queryByRole('button', { name: 'Leídas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Actualizar contenido' })).not.toBeInTheDocument();
  });

  it('marks cached unread notifications even when returning to persistent NotificationsView', async () => {
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: { notifications: [makeNotif('n-1', 'pending')], pendingCount: 1 },
    } as any);

    const NavDriver: React.FC = () => {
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
        <MemoryRouter initialEntries={['/']}>
          <NavDriver />
          <Routes>
            <Route element={<PersistentViewHost isChatsRoute={false} />}>
              <Route path="/" element={<div>Home</div>} />
              <Route path="/notifications" element={<NotificationsView />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    act(() => {
      NotificationController.receiveRealtimeNotification(makeNotif('n-bg', 'pending'), qc);
    });
    expect(postSpy).not.toHaveBeenCalledWith('/notifications/read');

    act(() => {
      screen.getByText('Go Notifs').click();
    });

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/notifications/read');
    });
  });

  it('keeps scroll at top (y = 0) when already at top and new notification arrives', async () => {
    const n1 = makeNotif('n-1', 'seen');
    const n2 = makeNotif('n-2', 'seen');
    vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: { notifications: [n1, n2], pendingCount: 0 },
    } as any);

    let currentY = 0;
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => currentY);
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation((arg: any, yArg?: number) => {
      currentY = typeof arg === 'object' ? (arg.top ?? 0) : (yArg ?? 0);
    });
    const scrollBySpy = vi.spyOn(window, 'scrollBy').mockImplementation((_x: any, y: any) => {
      currentY += typeof _x === 'object' ? (_x.top ?? 0) : (y ?? 0);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/notifications']}>
          <NotificationsView />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByText(/@user_n-1/i)).toBeInTheDocument());
    scrollToSpy.mockClear();
    scrollBySpy.mockClear();

    act(() => {
      NotificationController.receiveRealtimeNotification(makeNotif('n-new', 'pending'), qc);
    });

    await waitFor(() => expect(screen.getByText(/@user_n-new/i)).toBeInTheDocument());
    expect(currentY).toBe(0);
    expect(scrollBySpy).not.toHaveBeenCalled();
  });

  it('maintains visual scroll position via anchor compensation when scrolled down and new notification arrives', async () => {
    const n1 = makeNotif('n-1', 'seen');
    const n2 = makeNotif('n-2', 'seen');
    vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: { notifications: [n1, n2], pendingCount: 0 },
    } as any);

    let currentY = 400;
    const anchorDocY: Record<string, number> = {
      'notif-n-1': 360,
      'notif-n-2': 500,
    };

    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => currentY);
    vi.spyOn(window, 'scrollTo').mockImplementation((arg: any, yArg?: number) => {
      currentY = typeof arg === 'object' ? (arg.top ?? 0) : (yArg ?? 0);
    });
    const scrollBySpy = vi.spyOn(window, 'scrollBy').mockImplementation((arg: any, yArg?: number) => {
      const delta = typeof arg === 'object' ? (arg.top ?? 0) : (yArg ?? 0);
      currentY += delta;
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/notifications']}>
          <NotificationsView />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByText(/@user_n-2/i)).toBeInTheDocument());

    const attachGeometry = () => {
      container.querySelectorAll<HTMLElement>('[data-scroll-anchor]').forEach((el) => {
        const key = el.getAttribute('data-scroll-anchor')!;
        el.getBoundingClientRect = () => {
          const hasNew = Boolean(container.querySelector('[data-scroll-anchor="notif-n-new"]'));
          const shift = hasNew ? 110 : 0;
          const top = (anchorDocY[key] ?? 100) + shift - currentY;
          return { top, bottom: top + 100, height: 100, width: 360, left: 0, right: 360 } as DOMRect;
        };
      });
    };

    attachGeometry();
    scrollBySpy.mockClear();

    act(() => {
      NotificationController.receiveRealtimeNotification(makeNotif('n-new', 'pending'), qc);
    });

    await waitFor(() => expect(screen.getByText(/@user_n-new/i)).toBeInTheDocument());

    expect(scrollBySpy).toHaveBeenCalledWith(0, 110);
    expect(currentY).toBe(510);
  });
});
