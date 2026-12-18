import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Header } from './layout/Header.js';

describe('Header Component', () => {
  it('renders title and subtitle correctly', () => {
    render(
      <MemoryRouter>
        <Header title="Mi Título" subtitle="Subtítulo de prueba" />
      </MemoryRouter>
    );
    expect(screen.getByText('Mi Título')).toBeInTheDocument();
    expect(screen.getByText('Subtítulo de prueba')).toBeInTheDocument();
  });

  it('renders back button when showBack is true', () => {
    render(
      <MemoryRouter>
        <Header title="Detalles" showBack={true} />
      </MemoryRouter>
    );
    expect(screen.getByLabelText('Volver atrás')).toBeInTheDocument();
  });

  it('hides refresh button on mobile only when hideRefreshOnMobile is true', () => {
    const onRefresh = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <Header title="Inicio" onRefresh={onRefresh} />
      </MemoryRouter>
    );
    const defaultBtn = screen.getByRole('button', { name: 'Actualizar contenido' });
    expect(defaultBtn.className).not.toContain('hidden md:flex');
    expect(defaultBtn.className).toContain('flex');

    rerender(
      <MemoryRouter>
        <Header title="Inicio" onRefresh={onRefresh} hideRefreshOnMobile />
      </MemoryRouter>
    );
    const hiddenMobileBtn = screen.getByRole('button', { name: 'Actualizar contenido' });
    expect(hiddenMobileBtn.className).toContain('hidden md:flex');
  });
});
