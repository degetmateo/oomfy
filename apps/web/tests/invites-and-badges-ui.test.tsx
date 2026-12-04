import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SignupFormCard } from '../src/components/auth/SignupFormCard.js';
import { MemberInvitesSection } from '../src/components/settings/MemberInvitesSection.js';
import { InvitesView } from '../src/views/InvitesView.js';
import { Navbar } from '../src/components/layout/Navbar.js';
import { MobileSideDrawer } from '../src/components/layout/MobileSideDrawer.js';
import { AdminEditUserModal } from '../src/components/admin/AdminEditUserModal.js';
import { AdminInvitesTab } from '../src/components/admin/AdminInvitesTab.js';
import { ApiClient } from '../src/services/api.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useUIStore } from '../src/stores/uiStore.js';
import { useDialogStore } from '../src/stores/dialogStore.js';

describe('Invite-Only Registration, Member/Admin Invites & Badges UI', () => {
  let client: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(useDialogStore.getState(), 'alert').mockResolvedValue(undefined as any);
    vi.spyOn(useDialogStore.getState(), 'confirm').mockResolvedValue(true as any);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  it('SignupFormCard pre-fills ?invite=, shows required invite field, and submits invite_code', async () => {
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: { disable_signups: false, invite_only_signups: true } } as any);
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true } as any);

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/signup?invite=OOMFY-TEST']}>
          <SignupFormCard />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const inviteInput = await screen.findByLabelText(/Código de invitación/i);
    expect((inviteInput as HTMLInputElement).value).toBe('OOMFY-TEST');
    await waitFor(() => expect(inviteInput).toBeRequired());

    fireEvent.change(screen.getByLabelText(/^Nombre$/i), { target: { value: 'Bob' } });
    fireEvent.change(screen.getByLabelText(/Nombre de Usuario/i), { target: { value: 'bob_dev' } });
    fireEvent.change(screen.getByLabelText(/Correo Electrónico/i), { target: { value: 'bob@test.com' } });
    fireEvent.change(screen.getByLabelText(/^Contraseña$/i), { target: { value: 'Password123!' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Registrarse/i }));

    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/auth/signup', expect.objectContaining({ invite_code: 'OOMFY-TEST' })));
  });

  it('MemberInvitesSection renders invited count, invitees, and generates a new invite code', async () => {
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: {
        invite_only_signups: true, allow_member_invites: true, cooldown_hours: 168, can_generate: true, next_available_at: null, invited_count: 1,
        codes: [{ id: 'c1', code: 'OOMFY-OLD1', created_by_id: 'u1', created_by_username: 'alice', created_by_role: 'member', is_admin_created: false, status: 'used', used_by_id: 'u2', used_by_username: 'bob', used_at: new Date().toISOString(), revoked_at: null, created_at: new Date().toISOString() }],
      },
    } as any);
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true, data: { id: 'c2', code: 'OOMFY-NEW2' } } as any);

    render(<QueryClientProvider client={client}><MemberInvitesSection /></QueryClientProvider>);
    expect(await screen.findByText('Invitados: 1')).toBeInTheDocument();
    expect(screen.getByText(/Usado por @bob/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Generar código de invitación/i }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/invites/me', {}));
  });

  it('AdminEditUserModal toggles grantable badges and resets user invite cooldown', async () => {
    const putSpy = vi.spyOn(ApiClient, 'put').mockResolvedValue({ success: true } as any);
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true, message: 'OK' } as any);
    const user: any = { id: 'u-42', username: 'alice', name: 'Alice', role: 'member', status: 'active', badges: ['beta_tester'], created_at: new Date().toISOString() };

    render(<AdminEditUserModal user={user} onClose={vi.fn()} onSuccess={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Resetear cooldown/i }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/admin/invites/cooldown/reset', { user_id: 'u-42' }));

    fireEvent.click(screen.getByLabelText(/DE LOS PRIMEROS/i));
    fireEvent.click(screen.getByRole('button', { name: /Guardar Cambios/i }));
    await waitFor(() => expect(putSpy).toHaveBeenCalledWith('/admin/users/u-42', expect.objectContaining({ badges: ['beta_tester', 'early_adopter'] })));
  });

  it('AdminInvitesTab creates custom codes and revokes available codes', async () => {
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: [{ id: 'inv-1', code: 'OOMFY-VIP1', created_by_id: 'a1', created_by_username: 'admin', created_by_role: 'admin', is_admin_created: true, used_by_id: null, used_by_username: null, used_at: null, revoked_at: null, status: 'available', created_at: new Date().toISOString() }],
    } as any);
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true, data: [{ id: 'inv-2', code: 'OOMFY-CUSTOM' }] } as any);
    const delSpy = vi.spyOn(ApiClient, 'delete').mockResolvedValue({ success: true } as any);

    render(<QueryClientProvider client={client}><AdminInvitesTab /></QueryClientProvider>);
    expect(await screen.findByText('OOMFY-VIP1')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Código personalizado/i), { target: { value: 'OOMFY-CUSTOM' } });
    fireEvent.click(screen.getByRole('button', { name: /Generar código/i }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/admin/invites', { code: 'OOMFY-CUSTOM', count: 1 }));

    fireEvent.click(screen.getByRole('button', { name: /Revocar/i }));
    await waitFor(() => expect(delSpy).toHaveBeenCalledWith('/admin/invites/inv-1'));
  });

  it('exposes /invites in desktop Navbar and MobileSideDrawer and renders InvitesView cleanly', async () => {
    const authUser: any = { id: 'u1', username: 'alice', name: 'Alice', role: 'member', icon_url: null, banner_url: null };
    useAuthStore.setState({ user: authUser, token: 'tok', isAuthenticated: true, isLoading: false });
    useUIStore.setState({ isMobileDrawerOpen: true });
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: { invite_only_signups: false, allow_member_invites: true, cooldown_hours: 168, can_generate: true, next_available_at: null, invited_count: 2, codes: [] },
    } as any);

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <Navbar />
          <MobileSideDrawer />
          <InvitesView />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const inviteLinks = screen.getAllByRole('link', { name: 'Invitaciones' });
    expect(inviteLinks.length).toBeGreaterThanOrEqual(2);
    inviteLinks.forEach((link) => expect(link).toHaveAttribute('href', '/invites'));
    expect(await screen.findByText('Invitados: 2')).toBeInTheDocument();
  });
});
