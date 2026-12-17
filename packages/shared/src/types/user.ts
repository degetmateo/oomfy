import type { Publication } from './publication.js';
import type { GrantableBadgeId } from './badge.js';

export type Role = 'member' | 'tester' | 'mod' | 'admin';

export type UserStatus = 'pending' | 'active' | 'suspended';

export type ChatPrivacy = 'everyone' | 'following' | 'none';

export type ChatPrivacyDenyReason = 'blocked' | 'following_only' | 'none';

export interface UserImageMetadata {
  url: string | null;
  source?: 'imgbb' | 'cloudinary' | 'other' | null;
  cloudinary_public_id?: string | null;
  delete_url?: string | null;
  imgbb_id?: string | null;
}

export interface User {
  id: string; // UUID v7
  username: string;
  name: string;
  email: string;
  bio: string | null;
  pronouns?: string | null;
  location: string | null;
  link: string | null;
  role: Role;
  status: UserStatus;
  created_at: string;
  icon?: UserImageMetadata | null;
  banner?: UserImageMetadata | null;
  icon_url?: string | null;
  banner_url?: string | null;
  terms_accepted?: boolean;
  terms_accepted_at?: string | null;
  topics_onboarded_at?: string | null;
  pinned_publication_id?: string | null;
  reports_count?: number;
  badges?: GrantableBadgeId[];
  invited_by_username?: string | null;
  chat_privacy?: ChatPrivacy;
  notify_followers_on_connect?: boolean;
}

export interface OnlineFollowedUser {
  id: string;
  username: string;
  name: string;
  icon_url: string | null;
  connected_at: string;
}

export interface PublicUser {
  id: string;
  username: string;
  name: string;
  role: Role;
  bio: string | null;
  pronouns?: string | null;
  location: string | null;
  link: string | null;
  created_at: string;
  icon_url: string | null;
  banner_url: string | null;
  follower_count: number;
  followed_count: number;
  publication_count: number;
  terms_accepted?: boolean;
  terms_accepted_at?: string | null;
  topics_onboarded_at?: string | null;
  is_following?: boolean;
  follows_you?: boolean;
  mutual_connections_count?: number;
  is_blocked?: boolean;
  has_blocked_viewer?: boolean;
  pinned_publication_id?: string | null;
  pinned_publication?: Publication | null;
  reports_count?: number;
  badges?: GrantableBadgeId[];
  invited_by_username?: string | null;
  chat_privacy?: ChatPrivacy;
  can_message?: boolean;
  chat_privacy_reason?: ChatPrivacyDenyReason | null;
  notify_followers_on_connect?: boolean;
}
