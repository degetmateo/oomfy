import type { Role } from './user.js';

export type InviteCodeStatus = 'available' | 'used' | 'revoked';

export interface InviteCodeRecord {
  id: string;
  code: string;
  status: InviteCodeStatus;
  created_by_id: string;
  created_by_username: string;
  created_by_role: Role;
  is_admin_created: boolean;
  used_by_id: string | null;
  used_by_username: string | null;
  used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface MemberInviteSummary {
  invite_only_signups: boolean;
  allow_member_invites: boolean;
  cooldown_hours: number;
  can_generate: boolean;
  next_available_at: string | null;
  invited_count: number;
  codes: InviteCodeRecord[];
}

export interface PublicSignupConfig {
  disable_signups: boolean;
  invite_only_signups: boolean;
  turnstile_site_key?: string | null;
  turnstile_enabled?: boolean;
}
