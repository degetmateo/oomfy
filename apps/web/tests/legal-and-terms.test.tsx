import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PrivacyPolicyView } from '../src/views/PrivacyPolicyView.js';
import { TermsAndConditionsView } from '../src/views/TermsAndConditionsView.js';
import { SignupView } from '../src/views/SignupView.js';
import { TermsAcceptanceModal } from '../src/components/legal/TermsAcceptanceModal.js';
import { AdminLegalTab } from '../src/components/admin/AdminLegalTab.js';
import { invalidateLegalDocCache } from '../src/hooks/useLegalDocument.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useDialogStore } from '../src/stores/dialogStore.js';
import { ApiClient } from '../src/services/api.js';

describe('Legal Views, Signup Checkbox & Existing User Terms Popup', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    invalidateLegalDocCache();
    useAuthStore.setState({ user: null, token: null, isAuthenticated: false });
  });

  it('renders Privacy Policy and Terms & Conditions content accurately for Oomfy', () => {
    render(
      <MemoryRouter>
        <PrivacyPolicyView />
        <TermsAndConditionsView />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Política de Privacidad' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Términos y Condiciones' })).toBeInTheDocument();
    expect(screen.getAllByText(/ImgBB/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Upstash Redis/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Timeline "Para ti"/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/código de invitación válido/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/BETA TESTER/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Exportar datos/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Contenido generado por el usuario/i).length).toBeGreaterThan(0);
  });

  it('requires checking privacy/terms agreement before enabling signup submission', async () => {
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);
    render(<MemoryRouter><SignupView /></MemoryRouter>);

    const submitBtn = screen.getByRole('button', { name: 'Registrarse' });
    expect(submitBtn).toBeDisabled();

    const inputs = screen.getAllByRole('textbox');
    fireEvent.change(inputs[0], { target: { value: 'Mateo' } });
    fireEvent.change(inputs[1], { target: { value: 'mateo_dev' } });
    fireEvent.change(inputs[2], { target: { value: 'mateo@oomfy.online' } });
    const passInput = document.querySelector('input[type="password"]')!;
    fireEvent.change(passInput, { target: { value: 'password123' } });

    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    expect(submitBtn).not.toBeDisabled();

    fireEvent.submit(submitBtn.closest('form')!);
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/auth/signup', expect.objectContaining({ accepted_terms: true })));
  });

  it('shows popup to existing logged-in users with terms_accepted === false and hides on /terms or after accepting', async () => {
    const updatedUser: any = { id: 'u1', username: 'alice', name: 'Alice', role: 'member', terms_accepted: true };
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true, data: updatedUser } as any);

    useAuthStore.setState({
      isAuthenticated: true,
      token: 'tok',
      user: { id: 'u1', username: 'alice', name: 'Alice', role: 'member', terms_accepted: false } as any,
    });

    const { unmount } = render(<MemoryRouter initialEntries={['/terms']}><TermsAcceptanceModal /></MemoryRouter>);
    expect(screen.queryByText(/Aceptar y continuar/i)).toBeNull();
    unmount();

    render(<MemoryRouter initialEntries={['/']}><TermsAcceptanceModal /></MemoryRouter>);
    const acceptBtn = screen.getByRole('button', { name: /Aceptar y continuar/i });
    expect(acceptBtn).toBeInTheDocument();

    fireEvent.click(acceptBtn);
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/members/me/accept-terms'));
    expect(useAuthStore.getState().user?.terms_accepted).toBe(true);
  });

  it('loads server-customized legal document in TermsAndConditionsView and saves admin edits via AdminLegalTab', async () => {
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: {
        key: 'terms',
        title: 'Términos Dinámicos 2027',
        updated_at_label: 'Última actualización: enero de 2027',
        description: 'Versión editable desde admin',
        sections: [{ heading: '1. Regla Dinámica', paragraphs: ['Texto actualizado desde servidor.'] }],
        updated_at: new Date().toISOString(),
      },
    } as any);

    const { unmount } = render(<MemoryRouter><TermsAndConditionsView /></MemoryRouter>);
    expect(await screen.findByRole('heading', { level: 1, name: 'Términos Dinámicos 2027' })).toBeInTheDocument();
    expect(screen.getByText('Texto actualizado desde servidor.')).toBeInTheDocument();
    unmount();

    vi.spyOn(useDialogStore.getState(), 'alert').mockResolvedValue(undefined as any);
    const putSpy = vi.spyOn(ApiClient, 'put').mockResolvedValue({ success: true } as any);
    render(<MemoryRouter><AdminLegalTab /></MemoryRouter>);

    const titleInput = await screen.findByLabelText('Título');
    await waitFor(() => expect((titleInput as HTMLInputElement).value).toBe('Términos Dinámicos 2027'));
    fireEvent.change(titleInput, { target: { value: 'Términos Actualizados Admin' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Solicitar nueva aceptación/i }));
    fireEvent.click(screen.getByRole('button', { name: /Guardar cambios/i }));

    await waitFor(() => expect(putSpy).toHaveBeenCalledWith('/admin/legal/terms', expect.objectContaining({
      title: 'Términos Actualizados Admin',
      require_reacceptance: true,
    })));
  });
});

