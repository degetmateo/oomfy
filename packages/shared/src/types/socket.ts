import { ChatMessage } from './chat.js';
import { Notification } from './notification.js';
import { OnlineFollowedUser } from './user.js';

export interface ClientLeavePayload {
  activeChatId?: string | null;
  timestamp: number;
}

export interface ClientPresencePayload {
  activeChatId?: string | null;
  viewingNotifications?: boolean;
  visible?: boolean;
  focused?: boolean;
}

export interface ClientReturnPayload {
  since?: number | null;
  activeChatId?: string | null;
  viewingNotifications?: boolean;
  focused?: boolean;
  chatIds?: string[];
}

export interface NotificationsReadSyncPayload {
  readAt: number;
}

export interface ChatReadSyncPayload {
  chatId: string;
  readAt: number;
}

export interface ClientSyncPayload {
  serverTime: number;
  unread_notifications_count: number;
  unread_messages_count: number;
  missed_notifications: Notification[];
  missed_messages: Record<string, ChatMessage[]>;
  rejoined_chats: string[];
}

export interface ChatNudgeEventPayload {
  chatId: string;
  senderId: string;
  senderUsername: string;
  senderName: string;
  createdAt: string;
}

export interface UserConnectedAlertPayload {
  user: OnlineFollowedUser;
  reason: 'connect' | 'return';
  timestamp: string;
}

export interface FollowingOnlineUpdatePayload {
  type: 'online' | 'offline';
  userId: string;
  user?: OnlineFollowedUser;
}
