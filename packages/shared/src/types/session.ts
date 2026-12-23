export const AUTH_ERROR_CODES = {
  SESSION_REVOKED: 'SESSION_REVOKED',
  REFRESH_TOKEN_MISSING: 'REFRESH_TOKEN_MISSING',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  ORIGIN_FORBIDDEN: 'ORIGIN_FORBIDDEN',
  REQUIRE_REAUTH: 'REQUIRE_REAUTH',
  REAUTH_FAILED: 'REAUTH_FAILED',
} as const;

export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[keyof typeof AUTH_ERROR_CODES];

export interface Session {
  id: string; // UUID v7
  user_id: string;
  ip: string;
  platform: string;
  created_at: string;
  last_active_at?: string;
  is_current?: boolean;
}

