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

  it('renders Moderador and omits default Miembro badge for regular accounts', () => {
    const { rerender, container } = render(<PixelBadge role="mod" />);
    expect(screen.getByRole('button', { name: /Moderador/i })).toBeInTheDocument();

    rerender(<PixelBadge role="member" />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('button', { name: /Miembro/i })).toBeNull();

    rerender(<PixelBadge role="tester" />);
    expect(screen.getByRole('button', { name: /BETA TESTER/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Miembro/i })).toBeNull();

    rerender(<PixelBadge />);
    expect(container.firstChild).toBeNull();
  });

  it('renders BETA TESTER & DE LOS PRIMEROS badges and toggles tooltip state on click', () => {
    render(<PixelBadge role="member" badges={['beta_tester', 'early_adopter']} variant="profile" />);
    expect(screen.queryByRole('button', { name: /^Miembro:/i })).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(2);
    const betaBtn = screen.getByRole('button', { name: /BETA TESTER/i });
    const earlyBtn = screen.getByRole('button', { name: /DE LOS PRIMEROS/i });
    expect(betaBtn).toBeInTheDocument();
    expect(earlyBtn).toBeInTheDocument();
    expect(betaBtn).toHaveAttribute('popovertargetaction', 'show');
    fireEvent.click(betaBtn);
    expect(betaBtn).toHaveAttribute('aria-expanded', 'true');
  });

  it('enforces unified 24x24 viewBox geometry and aligned container classes across all badges', () => {
    const { container, rerender } = render(
      <PixelBadge role="admin" badges={['beta_tester', 'early_adopter']} variant="inline" />
    );
    const inlineButtons = screen.getAllByRole('button');
    expect(inlineButtons).toHaveLength(3);
    inlineButtons.forEach((btn) => {
      expect(btn.className).toContain('w-5');
      expect(btn.className).toContain('h-5');
      expect(btn.className).toContain('justify-center');
    });

    rerender(<PixelBadge role="mod" badges={['beta_tester', 'early_adopter']} variant="profile" />);
    const profileButtons = screen.getAllByRole('button');
    expect(profileButtons).toHaveLength(3);
    profileButtons.forEach((btn) => {
      expect(btn.className).toContain('h-6');
      expect(btn.querySelector('.oomfy-badge-label')).not.toBeNull();
    });

    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThanOrEqual(6);
    svgs.forEach((svg) => {
      expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg.className.baseVal).toContain('shrink-0');
    });
  });
});
