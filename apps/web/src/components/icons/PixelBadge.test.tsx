import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PixelBadge } from './PixelBadge.js';

describe('PixelBadge / UserBadges Component', () => {
  it('renders Administrador icon badge with accessible tooltip and without legacy [ADMIN] text', () => {
    render(<PixelBadge role="admin" />);
    expect(screen.queryByText('[ADMIN]')).not.toBeInTheDocument();
    const btn = screen.getByRole('button', { name: /Administrador/i });
    expect(btn).toBeInTheDocument();
    const tipId = btn.getAttribute('aria-describedby')!;
    const tooltip = document.getElementById(tipId);
    expect(tooltip).toHaveAttribute('role', 'tooltip');
    expect(tooltip?.getAttribute('popover')).toBeTruthy();
  });

  it('renders Moderador and Miembro icon badges cleanly', () => {
    const { rerender } = render(<PixelBadge role="mod" />);
    expect(screen.getByRole('button', { name: /Moderador/i })).toBeInTheDocument();

    rerender(<PixelBadge role="member" />);
    expect(screen.getByRole('button', { name: /Miembro/i })).toBeInTheDocument();

    rerender(<PixelBadge role="tester" />);
    expect(screen.getByRole('button', { name: /Miembro/i })).toBeInTheDocument();

    rerender(<PixelBadge />);
    expect(screen.getByRole('button', { name: /Miembro/i })).toBeInTheDocument();
  });

  it('renders BETA TESTER & DE LOS PRIMEROS badges and toggles tooltip state on click', () => {
    render(<PixelBadge role="member" badges={['beta_tester', 'early_adopter']} variant="profile" />);
    const betaBtn = screen.getByRole('button', { name: /BETA TESTER/i });
    const earlyBtn = screen.getByRole('button', { name: /DE LOS PRIMEROS/i });
    expect(betaBtn).toBeInTheDocument();
    expect(earlyBtn).toBeInTheDocument();
    fireEvent.click(betaBtn);
    expect(betaBtn).toHaveAttribute('aria-expanded', 'true');
  });
});
