import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { Aside } from './Aside.js';
import { CollapsibleAsideBanner } from './CollapsibleAsideBanner.js';
import { getCollapsibleBannerStorageKey } from '../../hooks/useCollapsibleBanner.js';
import { ApiClient } from '../../services/api.js';
import { useAuthStore } from '../../stores/authStore.js';
import { usePresenceStore } from '../../stores/presenceStore.js';
import { useRadioStore } from '../../stores/radioStore.js';

function setDesktopMatchMedia() {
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
}

describe('CollapsibleAsideBanner', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    usePresenceStore.getState().clear();
    useRadioStore.getState().resetAll();
    setDesktopMatchMedia();
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u-viewer', username: 'alice', name: 'Alice', role: 'member' } as any,
    });
  });

  it('defaults to expanded with upward chevron and toggles collapse state on header click', () => {
    const { container } = render(
      <CollapsibleAsideBanner storageKey="test-banner" title="Test Banner">
        <p>Contenido del banner</p>
      </CollapsibleAsideBanner>
    );

    const toggleBtn = screen.getByRole('button', { name: 'Test Banner' });
    const chevron = container.querySelector('[data-banner-chevron]');
    const content = screen.getByText('Contenido del banner').parentElement!;

    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(chevron).toHaveAttribute('data-banner-chevron', 'up');
    expect(content).not.toHaveAttribute('hidden');

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(chevron).toHaveAttribute('data-banner-chevron', 'down');
    expect(content).toHaveAttribute('hidden');

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(chevron).toHaveAttribute('data-banner-chevron', 'up');
    expect(content).not.toHaveAttribute('hidden');
  });

  it('keeps headerAction clicks independent from toggling collapse state', () => {
    const onAction = vi.fn();
    render(
      <CollapsibleAsideBanner
        storageKey="action-banner"
        title="Banner con acción"
        headerAction={
          <button type="button" onClick={onAction}>
            Crear
          </button>
        }
      >
        <p>Cuerpo</p>
      </CollapsibleAsideBanner>
    );

    const toggleBtn = screen.getByRole('button', { name: 'Banner con acción' });
    const actionBtn = screen.getByRole('button', { name: 'Crear' });

    fireEvent.click(actionBtn);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });

  it('persists collapsed state in localStorage across remounts', () => {
    const { unmount } = render(
      <CollapsibleAsideBanner storageKey="persisted-banner" title="Persistente">
        <p>Cuerpo persistente</p>
      </CollapsibleAsideBanner>
    );

    const toggleBtn = screen.getByRole('button', { name: 'Persistente' });
    fireEvent.click(toggleBtn);
    expect(window.localStorage.getItem(getCollapsibleBannerStorageKey('persisted-banner'))).toBe('1');
    unmount();

    render(
      <CollapsibleAsideBanner storageKey="persisted-banner" title="Persistente">
        <p>Cuerpo persistente</p>
      </CollapsibleAsideBanner>
    );
    expect(screen.getByRole('button', { name: 'Persistente' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('renders all 4 desktop Aside banners as independently collapsible', async () => {
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [] });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <Aside />
        </QueryClientProvider>
      </MemoryRouter>
    );

    const conectBtn = await screen.findByRole('button', { name: 'Conectados' });
    const radioBtn = screen.getByRole('button', { name: 'Radio Oomfy' });
    const weeklyBtn = screen.getByRole('button', { name: 'Publicación semanal' });
    const suggestedBtn = screen.getByRole('button', { name: 'A quién seguir' });

    expect(conectBtn).toHaveAttribute('aria-expanded', 'true');
    expect(radioBtn).toHaveAttribute('aria-expanded', 'true');
    expect(weeklyBtn).toHaveAttribute('aria-expanded', 'true');
    expect(suggestedBtn).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(weeklyBtn);
    expect(weeklyBtn).toHaveAttribute('aria-expanded', 'false');
    expect(conectBtn).toHaveAttribute('aria-expanded', 'true');
    expect(radioBtn).toHaveAttribute('aria-expanded', 'true');
    expect(suggestedBtn).toHaveAttribute('aria-expanded', 'true');
  });
});
