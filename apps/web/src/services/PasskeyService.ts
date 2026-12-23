import {
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  startAuthentication,
  startRegistration,
  WebAuthnAbortService,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import type { PasskeyListResponse, PasskeySummary, PublicUser } from '@oomfy/shared';
import { ApiClient } from './api.js';
import { useAuthStore } from '../stores/authStore.js';
import {
  hasSignalCurrentUserDetailsSupport,
  signalAllAcceptedCredentialsSafe,
  signalCurrentUserDetailsSafe,
  signalUnknownCredentialSafe,
} from './passkeySignalHelper.js';

export interface PasskeyAuthResponse {
  success: boolean;
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
}

export class PasskeyService {
  public static isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      return browserSupportsWebAuthn();
    } catch {
      return false;
    }
  }

  public static async isConditionalAutofillSupported(): Promise<boolean> {
    if (!this.isSupported()) return false;
    try {
      const pkc = window.PublicKeyCredential as unknown as {
        getClientCapabilities?: () => Promise<{ conditionalGet?: boolean }>;
      };
      if (typeof pkc?.getClientCapabilities === 'function') {
        const caps = await pkc.getClientCapabilities();
        return Boolean(caps.conditionalGet);
      }
      return await browserSupportsWebAuthnAutofill();
    } catch {
      return false;
    }
  }

  public static isUserCancellationError(err: unknown): boolean {
    const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
    return name === 'NotAllowedError' || name === 'AbortError';
  }

  public static isDuplicatePasskeyError(err: unknown): boolean {
    const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
    return name === 'InvalidStateError';
  }

  public static cancelPendingCeremony(): void {
    try {
      WebAuthnAbortService.cancelCeremony();
    } catch {}
  }

  public static async registerNewPasskey(opts?: { name?: string; promotion?: boolean }): Promise<PasskeySummary> {
    const optionsRes = await ApiClient.post<{
      success: boolean;
      options: PublicKeyCredentialCreationOptionsJSON;
      challengeId: string;
    }>(
      '/auth/passkeys/register/options',
      { promotion: Boolean(opts?.promotion) }
    );
    const attestation = await startRegistration({ optionsJSON: optionsRes.options });
    try {
      const verifyRes = await ApiClient.post<{ success: boolean; passkey: PasskeySummary }>(
        '/auth/passkeys/register/verify',
        {
          challengeId: optionsRes.challengeId,
          response: attestation,
          ...(opts?.name?.trim() ? { name: opts.name.trim() } : {}),
        }
      );
      return verifyRes.passkey;
    } catch (err) {
      const status = err && typeof err === 'object' && 'status' in err ? Number((err as { status?: unknown }).status) : 0;
      if (status === 400 || status === 422) {
        await signalUnknownCredentialSafe(optionsRes.options.rp?.id, attestation.id);
      }
      throw err;
    }
  }

  public static async loginWithPasskey(): Promise<PasskeyAuthResponse> {
    this.cancelPendingCeremony();
    const optsRes = await ApiClient.post<{
      success: boolean;
      options: PublicKeyCredentialRequestOptionsJSON;
      challengeId: string;
    }>('/auth/passkeys/login/options', {});
    const assertion = await startAuthentication({ optionsJSON: optsRes.options });
    return ApiClient.post<PasskeyAuthResponse>('/auth/passkeys/login/verify', {
      challengeId: optsRes.challengeId,
      response: assertion,
    });
  }

  public static async startConditionalAutofill(
    onSuccess: (authRes: PasskeyAuthResponse) => void | Promise<void>
  ): Promise<void> {
    if (!(await this.isConditionalAutofillSupported())) return;
    const optsRes = await ApiClient.post<{
      success: boolean;
      options: PublicKeyCredentialRequestOptionsJSON;
      challengeId: string;
    }>('/auth/passkeys/login/options', {});
    try {
      const assertion = await startAuthentication({ optionsJSON: optsRes.options, useBrowserAutofill: true });
      const authRes = await ApiClient.post<PasskeyAuthResponse>('/auth/passkeys/login/verify', {
        challengeId: optsRes.challengeId,
        response: assertion,
      });
      await onSuccess(authRes);
    } catch (err) {
      if (this.isUserCancellationError(err)) return;
    }
  }

  public static async reauthWithPassword(password: string): Promise<void> {
    const res = await ApiClient.post<{ success: boolean; accessToken: string }>('/auth/reauth', { password });
    if (res.accessToken) useAuthStore.getState().setToken(res.accessToken);
  }

  public static async reauthWithPasskey(): Promise<void> {
    this.cancelPendingCeremony();
    const optsRes = await ApiClient.post<{
      success: boolean;
      options: PublicKeyCredentialRequestOptionsJSON;
      challengeId: string;
    }>(
      '/auth/passkeys/reauth/options',
      {}
    );
    const assertion = await startAuthentication({ optionsJSON: optsRes.options });
    const verifyRes = await ApiClient.post<{ success: boolean; accessToken: string }>(
      '/auth/passkeys/reauth/verify',
      { challengeId: optsRes.challengeId, response: assertion }
    );
    if (verifyRes.accessToken) useAuthStore.getState().setToken(verifyRes.accessToken);
  }

  public static async listPasskeys(): Promise<PasskeyListResponse> {
    const res = await ApiClient.get<{ success: boolean; data: PasskeyListResponse }>('/auth/passkeys');
    return res.data;
  }

  public static async renamePasskey(id: string, name: string): Promise<PasskeySummary> {
    const res = await ApiClient.patch<{ success: boolean; passkey: PasskeySummary }>(
      `/auth/passkeys/${encodeURIComponent(id)}`,
      { name }
    );
    return res.passkey;
  }

  public static async deletePasskey(id: string): Promise<void> {
    await ApiClient.delete(`/auth/passkeys/${encodeURIComponent(id)}`);
  }

  public static syncAcceptedCredentials = signalAllAcceptedCredentialsSafe;

  public static async syncUpdatedUsername(name: string, displayName: string): Promise<void> {
    if (!this.isSupported() || !hasSignalCurrentUserDetailsSupport()) return;
    try {
      const data = await this.listPasskeys();
      await signalCurrentUserDetailsSafe(data.rpId, data.userId, name, displayName);
    } catch {}
  }
}
