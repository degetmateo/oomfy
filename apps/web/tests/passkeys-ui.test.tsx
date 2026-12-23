import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AUTH_ERROR_CODES } from '@oomfy/shared';
import * as simplewebauthnBrowser from '@simplewebauthn/browser';
import { SigninFormCard } from '../src/components/auth/SigninFormCard.js';
import { SecuritySettingsTab } from '../src/components/settings/SecuritySettingsTab.js';
import { VerifyView } from '../src/views/VerifyView.js';
import { ApiClient } from '../src/services/api.js';
import { PasskeyService } from '../src/services/PasskeyService.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { setAccessToken } from '../src/services/sessionTokenMemory.js';

vi.mock('@simplewebauthn/browser', () => ({
  browserSupportsWebAuthn: vi.fn(),
  browserSupportsWebAuthnAutofill: vi.fn().mockResolvedValue(false),
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
  WebAuthnAbortService: { cancelCeremony: vi.fn() },
}));

vi.mock('../src/hooks/useTurnstileConfig.js', () => ({
  useTurnstileConfig: () => ({ siteKey: '' }),
}));

describe('Passkeys UI Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(simplewebauthnBrowser.browserSupportsWebAuthn).mockReturnValue(true);
    vi.mocked(simplewebauthnBrowser.browserSupportsWebAuthnAutofill).mockResolvedValue(false);
    vi.mocked(simplewebauthnBrowser.startAuthentication).mockReset();
    vi.mocked(simplewebauthnBrowser.startRegistration).mockReset();
    useAuthStore.setState({
      user: { id: 'u1', username: 'alice', name: 'Alice', role: 'member' } as any,
      token: 'tok-1',
      isAuthenticated: true,
      isLoading: false,
    });
  });

  it('hides Passkey options when WebAuthn is unsupported', () => {
    vi.mocked(simplewebauthnBrowser.browserSupportsWebAuthn).mockReturnValue(false);

    render(
      <MemoryRouter>
        <SigninFormCard isDedicatedPage />
      </MemoryRouter>
    );
    expect(screen.queryByRole('button', { name: /Iniciar sesión con Passkey/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Iniciar sesión$/i })).toBeInTheDocument();

    render(
      <MemoryRouter>
        <SecuritySettingsTab />
      </MemoryRouter>
    );
    expect(screen.queryByRole('heading', { name: 'Passkeys' })).not.toBeInTheDocument();
    expect(screen.getByText('Cambiar Contraseña')).toBeInTheDocument();
  });

  it('renders Passkey login with webauthn autocomplete and silently handles NotAllowedError', async () => {
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValueOnce({
      success: true,
      challengeId: 'chal-1',
      options: { challenge: 'abc', rpId: 'localhost', allowCredentials: [] },
    });
    const cancelErr = new Error('Cancelled');
    cancelErr.name = 'NotAllowedError';
    vi.mocked(simplewebauthnBrowser.startAuthentication).mockRejectedValueOnce(cancelErr);

    render(
      <MemoryRouter>
        <SigninFormCard isDedicatedPage />
      </MemoryRouter>
    );

    const input = screen.getByLabelText(/Usuario o Correo/i);
    expect(input.getAttribute('autocomplete')).toBe('username webauthn');

    const passkeyBtn = screen.getByRole('button', { name: /Iniciar sesión con Passkey/i });
    fireEvent.click(passkeyBtn);

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/auth/passkeys/login/options', {});
      expect(simplewebauthnBrowser.startAuthentication).toHaveBeenCalled();
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('opens ReauthModal on REQUIRE_REAUTH and retries passkey registration after password confirmation', async () => {
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: { rpId: 'localhost', userId: 'dTE', passkeys: [] },
    });

    const reauthError = Object.assign(new Error('Reauth required'), {
      status: 403,
      code: AUTH_ERROR_CODES.REQUIRE_REAUTH,
    });
    const postSpy = vi
      .spyOn(ApiClient, 'post')
      .mockRejectedValueOnce(reauthError)
      .mockResolvedValueOnce({ success: true, accessToken: 'fresh-tok' })
      .mockResolvedValueOnce({
        success: true,
        challengeId: 'reg-chal-id-1',
        options: { challenge: 'reg-chal', rp: { id: 'localhost', name: 'oomfy' } },
      })
      .mockResolvedValueOnce({
        success: true,
        passkey: {
          id: 'pk-new',
          credential_id: 'Y3JlZC1uZXc',
          name: 'Mi Laptop',
          device_type: 'multiDevice',
          backed_up: true,
          transports: ['internal'],
          aaguid: null,
          created_at: '2026-12-23T00:00:00.000Z',
          last_used_at: null,
        },
      });
    vi.mocked(simplewebauthnBrowser.startRegistration).mockResolvedValueOnce({ id: 'Y3JlZC1uZXc' } as any);

    render(
      <MemoryRouter>
        <SecuritySettingsTab />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText(/Aún no tienes Passkeys registradas/i)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/Nombre del dispositivo/i), { target: { value: 'Mi Laptop' } });
    fireEvent.click(screen.getByRole('button', { name: /Activar nueva Passkey/i }));

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Confirma tu identidad' })).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/Contraseña actual/i, { selector: '#reauth-password' }), {
      target: { value: 'my-secret' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/auth/reauth', { password: 'my-secret' });
      expect(screen.getByText('Mi Laptop')).toBeInTheDocument();
    });
  });

  it('shows dismissible PasskeyPromoCard after account verification when WebAuthn is supported', async () => {
    vi.spyOn(ApiClient, 'post').mockResolvedValueOnce({
      success: true,
      accessToken: 'a-tok',
      refreshToken: 'r-tok',
      user: { id: 'u1', username: 'alice', name: 'Alice', role: 'member' },
    });

    render(
      <MemoryRouter initialEntries={['/verify?token=valid-signup-token-123']}>
        <Routes>
          <Route path="/verify" element={<VerifyView />} />
          <Route path="/" element={<div>Feed</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/¿Quieres activar inicio rápido con Passkey\?/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }));
    await waitFor(() => expect(screen.getByText('Feed')).toBeInTheDocument());
  });

  it('does not refresh token or retry on 401 REAUTH_FAILED', async () => {
    setAccessToken('active-tok');
    const refreshSpy = vi.spyOn(ApiClient, 'refreshAccessToken').mockResolvedValue('new-tok');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: false, code: AUTH_ERROR_CODES.REAUTH_FAILED, message: 'Contraseña incorrecta.' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      })
    );

    await expect(ApiClient.post('/auth/reauth', { password: 'bad' })).rejects.toMatchObject({
      status: 401,
      code: AUTH_ERROR_CODES.REAUTH_FAILED,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(refreshSpy).not.toHaveBeenCalled();
  });

  it('signals unknown credential only on 400/422 verification failures, not 409 or 500', async () => {
    const signalSpy = vi.fn().mockResolvedValue(undefined);
    (window as any).PublicKeyCredential = { signalUnknownCredential: signalSpy };
    vi.mocked(simplewebauthnBrowser.startRegistration).mockResolvedValue({ id: 'Y3JlZC1pZA' } as any);

    const makeErr = (status: number) => Object.assign(new Error('err'), { status });
    vi.spyOn(ApiClient, 'post')
      .mockResolvedValueOnce({ success: true, challengeId: 'c1', options: { rp: { id: 'localhost' } } })
      .mockRejectedValueOnce(makeErr(409))
      .mockResolvedValueOnce({ success: true, challengeId: 'c2', options: { rp: { id: 'localhost' } } })
      .mockRejectedValueOnce(makeErr(500))
      .mockResolvedValueOnce({ success: true, challengeId: 'c3', options: { rp: { id: 'localhost' } } })
      .mockRejectedValueOnce(makeErr(400));

    await expect(PasskeyService.registerNewPasskey()).rejects.toMatchObject({ status: 409 });
    expect(signalSpy).not.toHaveBeenCalled();

    await expect(PasskeyService.registerNewPasskey()).rejects.toMatchObject({ status: 500 });
    expect(signalSpy).not.toHaveBeenCalled();

    await expect(PasskeyService.registerNewPasskey()).rejects.toMatchObject({ status: 400 });
    expect(signalSpy).toHaveBeenCalledTimes(1);
    expect(signalSpy).toHaveBeenCalledWith({ rpId: 'localhost', credentialId: 'Y3JlZC1pZA' });
  });
});
