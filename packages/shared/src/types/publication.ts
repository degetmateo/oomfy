import { Role } from './user.js';
import { PublicationPoll } from './poll.js';
import type { GrantableBadgeId } from './badge.js';
import type { PublicationTopic, PublicationMetrics } from './topic.js';

export type PublicationType = 'default' | 'reply' | 'quote' | 'shared';

export interface ReplyMention {
  id: string; // UUID
  username: string;
}

export interface UnmentionThreadResponse {
  root_publication_id: string;
  unmentioned: boolean;
  already_unmentioned: boolean;
  updated_replies_count: number;
}

export interface AuthorSnapshot {
  id: string; // UUID
  username: string;
  name: string;
  role: Role;
  icon_url: string | null;
  banner_url: string | null;
  badges?: GrantableBadgeId[];
}

export type MediaWarning = 'spoiler' | 'sensitive';
export type MediaType = 'image' | 'gif_video';

export interface MediaVariants {
  thumb?: string;
  feed?: string;
  large?: string;
  mp4?: string;
  webm?: string;
  poster?: string;
}

export interface StoredCloudinaryAssetRef {
  public_id: string;
  resource_type?: 'image' | 'video';
}

export interface MediaItem {
  url: string;
  source: 'imgbb' | 'cloudinary' | 'tenor' | 'other';
  index: number;
  type?: MediaType;
  variants?: MediaVariants;
  width?: number;
  height?: number;
  aspectRatio?: number;
  warning?: MediaWarning | null;
  is_gif?: boolean;
  cloudinary_public_id?: string | null;
  cloudinary_public_ids?: StoredCloudinaryAssetRef[];
  delete_url?: string | null;
  delete_urls?: string[];
  imgbb_id?: string | null;
  bytes?: number | null;
}

export interface SpotifyEmbed {
  type: 'spotify';
  url: string;
  title?: string;
  description?: string;
  author_name?: string;
  site_name?: string;
  media_kind?: string;
  iframe_url?: string;
  thumbnail_url?: string;
}

export interface AnimeEmbed {
  type: 'anilist' | 'myanimelist';
  url: string;
  title?: string;
  description?: string;
  thumbnail_url?: string;
  image?: string | null;
  site_name?: string;
  media_type?: 'anime' | 'manga';
  media_format?: string;
  score?: number | null;
  episodes?: number | null;
  chapters?: number | null;
  status?: string;
  genres?: string[];
  season_year?: number | null;
}

export interface WikipediaEmbed {
  type: 'wikipedia';
  url: string;
  title?: string;
  article_description?: string;
  description?: string;
  thumbnail_url?: string;
  image?: string | null;
  site_name?: string;
  language?: string;
}

export interface VideoEmbed {
  type: 'video';
  url: string;
  media_url: string;
  mime_type?: string;
  title?: string;
  site_name?: string;
}

export interface GenericEmbed {
  type: 'twitter' | 'tiktok' | 'youtube' | 'link';
  url: string;
  title?: string;
  description?: string;
  author_name?: string;
  author_username?: string;
  avatar_url?: string | null;
  thumbnail_url?: string;
  image?: string | null;
  site_name?: string;
  iframe_url?: string;
  video_id?: string;
}

export type PublicationEmbed = SpotifyEmbed | AnimeEmbed | WikipediaEmbed | VideoEmbed | GenericEmbed;

export interface Publication {
  id: string; // UUID v7
  author: AuthorSnapshot;
  type: PublicationType;
  content: string | null;
  created_at: string;
  parent_publication_id: string | null;
  root_publication_id: string | null;
  thread_ids?: string[];
  images?: MediaItem[];
  embeds?: PublicationEmbed[];
  poll?: PublicationPoll | null;
  upvotes_count: number;
  shares_count: number;
  quotes_count: number;
  comments_count: number;
  views_count?: number;
  topics?: PublicationTopic[];
  metrics?: PublicationMetrics;
  is_upvoted?: boolean;
  is_quoted?: boolean;
  is_shared?: boolean;
  is_bookmarked?: boolean;
  reports_count?: number;
  target_publication?: Publication | null;
  author_thread_preview?: Publication[];
  author_thread_remaining_count?: number;
  subthread_preview?: Publication[];
  subthread_remaining_count?: number;
  has_author_reply?: boolean;
  reply_mentions?: ReplyMention[];
  unmentioned_usernames?: string[];
  is_unmentioned_in_thread?: boolean;
}

export interface CreateThreadResponse {
  root: Publication;
  publications: Publication[];
}

export interface WeeklyTopPublicationResult {
  publication: Publication;
  interaction_score: number;
  breakdown: {
    likes: number;
    comments: number;
    shares: number;
    quotes: number;
    total_interactions: number;
  };
  window_days: number;
  window_start: string;
  window_end: string;
}
