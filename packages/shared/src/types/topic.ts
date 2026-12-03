import type { Publication } from './publication.js';

export interface PublicationTopic {
  topic_id: string;
  slug: string;
  confidence: number;
}

export interface PublicationMetrics {
  likes_count: number;
  replies_count: number;
  reposts_count: number;
  quotes_count: number;
  views_count: number;
}

export interface Topic {
  id: string;
  slug: string;
  name: string;
  is_active: boolean;
}

export interface UserTopicAffinity {
  topic_id: string;
  topic_slug: string;
  score: number;
  last_interaction_at: string;
}

export type TimelineKind = 'foryou' | 'global' | 'following';

export interface TimelinePageResponse {
  success: boolean;
  data: Publication[];
  next_cursor: string | null;
}
