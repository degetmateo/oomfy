import { RadioRoomRecord, RadioTrack } from '@oomfy/shared';

export const RADIO_ROOM_TTL_SEC = 7200; // 2 horas renovables con heartbeat
export const RADIO_HISTORY_MAX = 100;
export const RADIO_QUEUE_MAX = 200;
export const RADIO_PLAYLIST_IMPORT_MAX = 100;
export const RADIO_CHAT_RATE_WINDOW_SEC = 10;
export const RADIO_CHAT_RATE_MAX = 5;
export const RADIO_ACTIVE_ROOMS_KEY = 'radio:active_rooms';

export const radioRoomKey = (roomId: string) => `radio:room:${roomId}`;
export const radioQueueKey = (roomId: string) => `radio:queue:${roomId}`;
export const radioHistoryKey = (roomId: string) => `radio:history:${roomId}`;
export const radioListenersKey = (roomId: string) => `radio:listeners:${roomId}`;
export const radioChatRateKey = (roomId: string, userId: string) => `radio:ratelimit:chat:${roomId}:${userId}`;

export interface RadioStatePort {
  saveRoom(room: RadioRoomRecord): Promise<void>;
  getRoom(roomId: string): Promise<RadioRoomRecord | null>;
  deleteRoomAllKeys(roomId: string): Promise<void>;
  refreshRoomTtl(roomId: string): Promise<void>;

  pushQueueTrack(roomId: string, track: RadioTrack): Promise<void>;
  pushQueueTracks(roomId: string, tracks: RadioTrack[]): Promise<number>;
  getQueue(roomId: string): Promise<RadioTrack[]>;
  setQueue(roomId: string, tracks: RadioTrack[]): Promise<void>;
  shiftQueueTrack(roomId: string): Promise<RadioTrack | null>;
  removeQueueTrack(roomId: string, trackItemId: string): Promise<boolean>;

  getHistory(roomId: string): Promise<RadioTrack[]>;
  setHistory(roomId: string, tracks: RadioTrack[]): Promise<void>;

  addListener(roomId: string, userId: string): Promise<number>;
  removeListener(roomId: string, userId: string): Promise<number>;
  getListenerCount(roomId: string): Promise<number>;

  listActiveRoomIds(offset: number, limit: number): Promise<string[]>;
  setActiveRoomScore(roomId: string, listenerCount: number): Promise<void>;
  removeActiveRoom(roomId: string): Promise<void>;

  consumeChatRateLimit(roomId: string, userId: string): Promise<boolean>;
}
