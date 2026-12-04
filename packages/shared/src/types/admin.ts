import { Role } from './user.js';
import type { GrantableBadgeId } from './badge.js';

export interface SystemSettings {
  disable_post_creation: boolean;
  disable_profile_editing: boolean;
  disable_signups: boolean;
  disable_signins: boolean;
  invite_only_signups: boolean;
  allow_member_invites: boolean;
  member_invite_cooldown_hours: number;
  invite_cooldown_global_reset_at?: string | null;
}

export interface AdminUserSummary {
  id: string;
  username: string;
  name: string;
  role: Role;
  status: 'pending' | 'active' | 'suspended';
  created_at: string;
  publication_count?: number;
  follower_count?: number;
  badges?: GrantableBadgeId[];
  invited_by_username?: string | null;
  invited_count?: number;
}

export interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  totalPublications: number;
}

