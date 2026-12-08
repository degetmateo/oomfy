import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SettingsView } from './SettingsView.js';
import { useAuthStore } from '../stores/authStore.js';

function renderSettings(initialEntry = '/settings') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
          <Route path="/terms" element={<div>Términos</div>} />
          <Route path="/privacy" element={<div>Privacidad</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('SettingsView vertical drill-down navigation', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: { id: 'u1', username: 'alice', name: 'Alice', role: 'member', chat_privacy: 'everyone' } as any,
      isAuthenticated: true,
      isLoading: false,
    });
  });

  it('renders a vertical list of all 7 sections, logout, and legal links at /settings without horizontal tabs', () => {
    renderSettings('/settings');

    const nav = screen.getByRole('navigation', { name: 'Secciones de configuración' });
    expect(nav).toBeInTheDocument();

    const links = screen.getAllByRole('link');
    expect(links.some((l) => l.getAttribute('href') === '/settings?tab=account')).toBe(true);
    expect(links.some((l) => l.getAttribute('href') === '/settings?tab=chats')).toBe(true);
    expect(links.some((l) => l.getAttribute('href') === '/settings?tab=sounds')).toBe(true);
    expect(links.some((l) => l.getAttribute('href') === '/settings?tab=customization')).toBe(true);
    expect(links.some((l) => l.getAttribute('href') === '/settings?tab=security')).toBe(true);
    expect(links.some((l) => l.getAttribute('href') === '/settings?tab=sessions')).toBe(true);
    expect(links.some((l) => l.getAttribute('href') === '/settings?tab=app')).toBe(true);

    expect(screen.getByRole('button', { name: /Cerrar sesión/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Términos y Condiciones' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Política de Privacidad' })).toBeInTheDocument();
    expect(document.title).toBe('Configuración — oomfy');
  });

  it('drills into a subview when clicking a section and returns to the vertical list on Back', () => {
    renderSettings('/settings');

    const securityLink = screen.getByRole('link', { name: /Seguridad/i });
    fireEvent.click(securityLink);

    expect(screen.queryByRole('navigation', { name: 'Secciones de configuración' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Seguridad' })).toBeInTheDocument();
    expect(screen.getByText('Cambiar Contraseña')).toBeInTheDocument();
    expect(document.title).toBe('Seguridad | Configuración — oomfy');

    const backButton = screen.getByRole('button', { name: 'Volver a Configuración' });
    expect(document.activeElement).toBe(backButton);

    fireEvent.click(backButton);
    expect(screen.getByRole('navigation', { name: 'Secciones de configuración' })).toBeInTheDocument();
    const restoredLink = screen.getByRole('link', { name: /Seguridad/i });
    expect(document.activeElement).toBe(restoredLink);
  });

  it('returns to the root vertical list when Back is clicked from a direct deep-link', () => {
    renderSettings('/settings?tab=sounds');

    expect(screen.getByRole('heading', { name: 'Sonidos' })).toBeInTheDocument();
    expect(screen.getByText('Sonidos de la aplicación')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Volver a Configuración' }));
    expect(screen.getByRole('navigation', { name: 'Secciones de configuración' })).toBeInTheDocument();
  });

  it('falls back to the vertical list when ?tab= is unknown', () => {
    renderSettings('/settings?tab=does-not-exist');
    expect(screen.getByRole('navigation', { name: 'Secciones de configuración' })).toBeInTheDocument();
  });
});
