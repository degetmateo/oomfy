export type PasskeyDeviceType = 'singleDevice' | 'multiDevice';

export interface PasskeySummary {
  id: string;
  credential_id: string;
  name: string | null;
  device_type: PasskeyDeviceType;
  backed_up: boolean;
  transports: string[];
  aaguid: string | null;
  created_at: string;
  last_used_at: string | null;
}

export interface PasskeyListResponse {
  rpId: string;
  userId: string;
  passkeys: PasskeySummary[];
}
