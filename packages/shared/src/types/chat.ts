import { AuthorSnapshot, Publication, PublicationEmbed } from './publication.js';

export interface Participant {
  id: string; // UUID v7
  chat_id: string;
  user_id: string;
  joined_at: string;
  role: 'member' | 'admin';
  user: AuthorSnapshot;
}

export interface ChatMessageReply {
  id: string;
  content: string;
  sender_username: string;
  sender_name?: string;
}

export interface ChatMessage {
  id: string; // UUID v7
  chat_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  updated_at: string | null;
  status: 'sent' | 'delivered' | 'read' | 'seen';
  sender?: AuthorSnapshot;
  reply_to?: ChatMessageReply | null;
  reply_to_id?: string | null;
  media_urls?: string[];
  gif_url?: string | null;
  embeds?: PublicationEmbed[];
  quoted_publication?: Publication | null;
}

export interface Chat {
  id: string; // UUID v7
  type: 'private' | 'group';
  created_at: string;
  updated_at?: string;
  participants: Participant[];
  last_message?: ChatMessage | null;
  unread_count?: number;
  can_message?: boolean;
  cannot_message_reason?: string | null;
}

export interface ChatsListPageResponse {
  success: boolean;
  data: Chat[];
  hasMore?: boolean;
  nextCursor?: string | null;
  totalUnread?: number;
}

