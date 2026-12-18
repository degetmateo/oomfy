import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HomeView } from '../src/views/HomeView.js';
import { ExploreView } from '../src/views/ExploreView.js';
import { ApiClient } from '../src/services/api.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { usePresenceStore } from '../src/stores/presenceStore.js';

const onlineUsers = [
  { id: 'u-1', username: 'bruno', name: 'Bruno', icon_url: null, connected_at: new Date().toISOString() },
  { id: 'u-2', username: 'carla', name: 'Carla', icon_url: null, connected_at: new Date().toISOString() },
];

describe('Mobile Header Online Following Indicator in HomeView and ExploreView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    usePresenceStore.getState().clear();
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u-me', username: 'alice', name: 'Alice', role: 'member' } as any,
    });
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('max-width: 1023px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/follows/online') return { success: true, data: onlineUsers } as any;
      if (url === '/topics/me') return { success: true, data: { topics: [], onboarded: true } } as any;
      return { success: true, data: [], next_cursor: null } as any;
    });
  });

  it('HomeView hides refresh on mobile, shows online following count, and opens popup listing connected users', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter initialEntries={['/']}>
        <QueryClientProvider client={qc}><HomeView /></QueryClientProvider>
      </MemoryRouter>
    );

    const refreshBtn = screen.getByRole('button', { name: 'Actualizar contenido' });
    expect(refreshBtn.className).toContain('hidden md:flex');

    const onlineBtn = await screen.findByTestId('mobile-online-following-btn');
    await waitFor(() => expect(onlineBtn).toHaveTextContent('2'));
    expect(onlineBtn).toHaveTextContent(/Conectados/i);

    fireEvent.click(onlineBtn);
    expect(await screen.findByRole('link', { name: /@bruno/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /@carla/i })).toBeInTheDocument();
  });

  it('ExploreView hides refresh on mobile, shows online following count, and opens popup listing connected users', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter initialEntries={['/explore']}>
        <QueryClientProvider client={qc}><ExploreView /></QueryClientProvider>
      </MemoryRouter>
    );

    const refreshBtn = screen.getByRole('button', { name: 'Actualizar contenido' });
    expect(refreshBtn.className).toContain('hidden md:flex');

    const onlineBtn = await screen.findByTestId('mobile-online-following-btn');
    await waitFor(() => expect(onlineBtn).toHaveTextContent('2'));

    fireEvent.click(onlineBtn);
    expect(await screen.findByRole('link', { name: /@bruno/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /@carla/i })).toBeInTheDocument();
  });
});
