export type RadioProvider = 'youtube' | 'soundcloud' | 'spotify';
export type RadioRoomStatus = 'playing' | 'paused' | 'ended';
export type RadioReactionEmoji = '🔥' | '❤️' | '🎵' | '👏' | '✨' | '🕺';

export interface RadioTrack {
  id: string;
  trackId: string;
  provider: RadioProvider;
  title: string;
  authorName?: string;
  thumbnailUrl?: string;
  durationMs: number;
  addedBy: string;
  addedByUsername: string;
  addedAt: number;
}

export interface RadioRoomRecord {
  roomId: string;
  hostId: string;
  hostUsername: string;
  hostName: string;
  hostIconUrl: string | null;
  title: string;
  description: string;
  coverUrl: string | null;
  status: RadioRoomStatus;
  createdAt: number;
  currentTrack: RadioTrack | null;
  startedAt: number;
  pausedAtMs: number;
  isLoopEnabled: boolean;
  peakListeners: number;
  tracksPlayedCount: number;
}

export interface RadioRoomState extends RadioRoomRecord {
  queue: RadioTrack[];
  listenerCount: number;
  historyCount: number;
}

export interface RadioRoomSummary {
  roomId: string;
  hostId: string;
  hostUsername: string;
  hostName: string;
  hostIconUrl: string | null;
  title: string;
  description: string;
  coverUrl: string | null;
  status: RadioRoomStatus;
  createdAt: number;
  currentTrack: RadioTrack | null;
  startedAt: number;
  pausedAtMs: number;
  isLoopEnabled: boolean;
  listenerCount: number;
  queueLength: number;
}

export interface RadioSessionSummary {
  roomId: string;
  hostId: string;
  hostUsername: string;
  title: string;
  createdAt: string;
  endedAt: string;
  durationMs: number;
  peakListeners: number;
  tracksPlayedCount: number;
  reason: 'host_ended' | 'host_timeout' | 'expired';
}

export interface RadioStateEventPayload {
  room: RadioRoomState;
  serverTime: number;
  reason?: string;
}

export interface RadioListenersEventPayload {
  roomId: string;
  listenerCount: number;
  serverTime: number;
}

export interface RadioRoomsUpdatedPayload {
  rooms: RadioRoomSummary[];
  serverTime: number;
}

export interface RadioChatMessagePayload {
  id: string;
  roomId: string;
  userId: string;
  username: string;
  name: string;
  iconUrl: string | null;
  content: string;
  createdAt: string;
}

export interface RadioReactionPayload {
  id: string;
  roomId: string;
  userId: string;
  username: string;
  emoji: RadioReactionEmoji;
  createdAt: number;
}

export interface RadioEndedPayload {
  roomId: string;
  reason: 'host_ended' | 'host_timeout' | 'expired';
  serverTime: number;
  summary?: RadioSessionSummary;
}
