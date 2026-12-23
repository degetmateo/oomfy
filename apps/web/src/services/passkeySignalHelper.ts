import type { PasskeySummary } from '@oomfy/shared';

interface SignalPublicKeyCredential {
  signalUnknownCredential?: (opts: { rpId: string; credentialId: string }) => Promise<undefined>;
  signalAllAcceptedCredentials?: (opts: {
    rpId: string;
    userId: string;
    allAcceptedCredentialIds: string[];
  }) => Promise<undefined>;
  signalCurrentUserDetails?: (opts: {
    rpId: string;
    userId: string;
    name: string;
    displayName: string;
  }) => Promise<undefined>;
}

function getSignalApi(): SignalPublicKeyCredential | null {
  if (typeof window === 'undefined' || !('PublicKeyCredential' in window)) return null;
  return window.PublicKeyCredential as unknown as SignalPublicKeyCredential;
}

export function isValidBase64Url(value: string): boolean {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length % 4 !== 1 &&
    /^[A-Za-z0-9_-]+$/.test(value)
  );
}

export async function signalUnknownCredentialSafe(rpId: string | undefined, credentialId: string): Promise<void> {
  const api = getSignalApi();
  if (!api?.signalUnknownCredential || !rpId || !isValidBase64Url(credentialId)) return;
  try {
    await api.signalUnknownCredential({ rpId, credentialId });
  } catch (err) {
    console.warn('signalUnknownCredential warning:', err);
  }
}

export async function signalAllAcceptedCredentialsSafe(
  rpId: string | undefined,
  userId: string,
  passkeys: Pick<PasskeySummary, 'credential_id'>[]
): Promise<void> {
  const api = getSignalApi();
  if (!api?.signalAllAcceptedCredentials) return;
  const ids = passkeys.map((pk) => pk.credential_id);
  if (!rpId || !isValidBase64Url(userId) || !ids.every(isValidBase64Url)) return;
  try {
    await api.signalAllAcceptedCredentials({ rpId, userId, allAcceptedCredentialIds: ids });
  } catch (err) {
    console.warn('signalAllAcceptedCredentials warning:', err);
  }
}

export async function signalCurrentUserDetailsSafe(
  rpId: string | undefined,
  userId: string,
  name: string,
  displayName: string
): Promise<void> {
  const api = getSignalApi();
  if (!api?.signalCurrentUserDetails || !rpId || !isValidBase64Url(userId)) return;
  try {
    await api.signalCurrentUserDetails({ rpId, userId, name, displayName });
  } catch (err) {
    console.warn('signalCurrentUserDetails warning:', err);
  }
}

export function hasSignalCurrentUserDetailsSupport(): boolean {
  return Boolean(getSignalApi()?.signalCurrentUserDetails);
}
