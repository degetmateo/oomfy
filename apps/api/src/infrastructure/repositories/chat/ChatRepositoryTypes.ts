import { ChatMessage, Publication, PublicationEmbed } from '@oomfy/shared';

export interface ChatParticipant {
  id: string;
  user_id: string;
  username: string;
  name: string;
  icon_url: string | null;
}

export interface ChatLastMessage {
  id: string;
  content: string;
  sender_id: string;
  created_at: string;
}

export interface ChatRecord {
  id: string;
  type: 'private' | 'group';
  participant_ids: string[];
  participants: ChatParticipant[];
  last_message: ChatLastMessage | null;
  created_at: string;
  updated_at: string;
  unread_count?: number;
  can_message?: boolean;
  cannot_message_reason?: string | null;
}

export interface StoredMessageMediaMeta {
  url: string;
  source?: 'cloudinary' | 'imgbb' | 'other';
  cloudinary_public_id?: string | null;
  delete_url?: string | null;
  imgbb_id?: string | null;
  bytes?: number | null;
}

export type StoredMessageDoc = ChatMessage & {
  media_meta?: StoredMessageMediaMeta[];
};

export interface InsertMessageInput {
  id: string;
  chat_id: string;
  sender_id: string;
  sender: {
    id: string;
    username: string;
    name: string;
    role?: string;
    icon_url: string | null;
    banner_url?: string | null;
  };
  content?: string;
  reply_to?: ChatMessage['reply_to'];
  reply_to_id?: string | null;
  media_urls?: string[];
  media_meta?: StoredMessageMediaMeta[];
  gif_url?: string | null;
  embeds?: PublicationEmbed[];
  quoted_publication?: Publication | null;
  status?: 'sent' | 'seen';
  created_at?: string;
  updated_at?: string;
}

export interface ChatUserSyncPatch {
  name?: string;
  icon_url?: string | null;
  username?: string;
  role?: string;
}

export interface RewrittenMediaAsset {
  url: string;
  delete_url: string;
  imgbb_id: string;
}
