import { Redis } from '@upstash/redis';
import { RadioRoomRecord, RadioRoomStatus, RadioTrack } from '@oomfy/shared';
import {
  RADIO_ACTIVE_ROOMS_KEY,
  RADIO_CHAT_RATE_MAX,
  RADIO_CHAT_RATE_WINDOW_SEC,
  RADIO_HISTORY_MAX,
  RADIO_QUEUE_MAX,
  RADIO_ROOM_TTL_SEC,
  RadioStatePort,
  radioChatRateKey,
  radioHistoryKey,
  radioListenersKey,
  radioQueueKey,
  radioRoomKey,
} from './RadioStatePort.js';

function serializeRoom(room: RadioRoomRecord): Record<string, string> {
  return {
    roomId: room.roomId,
    hostId: room.hostId,
    hostUsername: room.hostUsername,
    hostName: room.hostName,
    hostIconUrl: room.hostIconUrl ?? '',
    title: room.title,
    description: room.description,
    coverUrl: room.coverUrl ?? '',
    status: room.status,
    createdAt: String(room.createdAt),
    currentTrack: room.currentTrack ? JSON.stringify(room.currentTrack) : '',
    startedAt: String(room.startedAt),
    pausedAtMs: String(room.pausedAtMs),
    isLoopEnabled: room.isLoopEnabled ? 'true' : 'false',
    peakListeners: String(room.peakListeners),
    tracksPlayedCount: String(room.tracksPlayedCount),
  };
}

export function normalizeRedisHash(raw: unknown): Record<string, string> | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (Array.isArray(raw)) {
    const obj: Record<string, string> = {};
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const k = String(raw[i]);
      const v = raw[i + 1];
      obj[k] = v === null || v === undefined ? '' : String(v);
    }
    return Object.keys(obj).length > 0 ? obj : null;
  }
  if (typeof raw === 'object') {
    const obj: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      obj[key] = value === null || value === undefined ? '' : String(value);
    }
    return Object.keys(obj).length > 0 ? obj : null;
  }
  return null;
}

function parseRoom(rawInput: unknown): RadioRoomRecord | null {
  const raw = normalizeRedisHash(rawInput);
  if (!raw || !raw.roomId || !raw.hostId) return null;
  let currentTrack: RadioTrack | null = null;
  if (raw.currentTrack) {
    try { currentTrack = JSON.parse(raw.currentTrack) as RadioTrack; } catch { currentTrack = null; }
  }
  return {
    roomId: raw.roomId,
    hostId: raw.hostId,
    hostUsername: raw.hostUsername || 'oomfy_user',
    hostName: raw.hostName || raw.hostUsername || 'Usuario',
    hostIconUrl: raw.hostIconUrl || null,
    title: raw.title || 'Radio Oomfy',
    description: raw.description || '',
    coverUrl: raw.coverUrl || null,
    status: (raw.status as RadioRoomStatus) || 'paused',
    createdAt: Number(raw.createdAt) || Date.now(),
    currentTrack,
    startedAt: Number(raw.startedAt) || 0,
    pausedAtMs: Number(raw.pausedAtMs) || 0,
    isLoopEnabled: raw.isLoopEnabled === 'true',
    peakListeners: Number(raw.peakListeners) || 0,
    tracksPlayedCount: Number(raw.tracksPlayedCount) || 0,
  };
}

export class UpstashRadioStateAdapter implements RadioStatePort {
  constructor(private readonly readClient: Redis, private readonly writeClient: Redis) {}

  public async saveRoom(room: RadioRoomRecord): Promise<void> {
    const key = radioRoomKey(room.roomId);
    const p = this.writeClient.pipeline();
    p.hset(key, serializeRoom(room));
    p.expire(key, RADIO_ROOM_TTL_SEC);
    await p.exec();
  }

  public async getRoom(roomId: string): Promise<RadioRoomRecord | null> {
    const raw = await this.writeClient.hgetall<Record<string, unknown>>(radioRoomKey(roomId));
    return parseRoom(raw);
  }

  public async deleteRoomAllKeys(roomId: string): Promise<void> {
    const p = this.writeClient.pipeline();
    p.del(radioRoomKey(roomId), radioQueueKey(roomId), radioHistoryKey(roomId), radioListenersKey(roomId));
    p.zrem(RADIO_ACTIVE_ROOMS_KEY, roomId);
    await p.exec();
  }

  public async refreshRoomTtl(roomId: string): Promise<void> {
    const p = this.writeClient.pipeline();
    p.expire(radioRoomKey(roomId), RADIO_ROOM_TTL_SEC);
    p.expire(radioQueueKey(roomId), RADIO_ROOM_TTL_SEC);
    p.expire(radioHistoryKey(roomId), RADIO_ROOM_TTL_SEC);
    p.expire(radioListenersKey(roomId), RADIO_ROOM_TTL_SEC);
    await p.exec();
  }

  public async pushQueueTrack(roomId: string, track: RadioTrack): Promise<void> {
    await this.pushQueueTracks(roomId, [track]);
  }

  public async pushQueueTracks(roomId: string, tracks: RadioTrack[]): Promise<number> {
    if (tracks.length === 0) return 0;
    const qKey = radioQueueKey(roomId);
    const currentLen = await this.writeClient.llen(qKey);
    const remaining = Math.max(0, RADIO_QUEUE_MAX - (Number(currentLen) || 0));
    const toPush = tracks.slice(0, remaining);
    if (toPush.length === 0) return 0;
    const p = this.writeClient.pipeline();
    p.rpush(qKey, ...toPush.map((t) => JSON.stringify(t)));
    p.ltrim(qKey, 0, RADIO_QUEUE_MAX - 1);
    p.expire(qKey, RADIO_ROOM_TTL_SEC);
    await p.exec();
    return toPush.length;
  }

  public async getQueue(roomId: string): Promise<RadioTrack[]> {
    const items = await this.writeClient.lrange<string>(radioQueueKey(roomId), 0, -1);
    if (!Array.isArray(items)) return [];
    const parsed: RadioTrack[] = [];
    for (const raw of items) {
      try {
        parsed.push(typeof raw === 'string' ? (JSON.parse(raw) as RadioTrack) : (raw as RadioTrack));
      } catch { /* ignore malformed entry */ }
    }
    return parsed;
  }

  private async replaceList(key: string, tracks: RadioTrack[]): Promise<void> {
    const p = this.writeClient.pipeline();
    p.del(key);
    if (tracks.length > 0) {
      p.rpush(key, ...tracks.map((t) => JSON.stringify(t)));
      p.expire(key, RADIO_ROOM_TTL_SEC);
    }
    await p.exec();
  }

  public async setQueue(roomId: string, tracks: RadioTrack[]): Promise<void> {
    await this.replaceList(radioQueueKey(roomId), tracks);
  }

  public async getHistory(roomId: string): Promise<RadioTrack[]> {
    const items = await this.writeClient.lrange<string>(radioHistoryKey(roomId), 0, -1);
    if (!Array.isArray(items)) return [];
    const parsed: RadioTrack[] = [];
    for (const raw of items) {
      try {
        parsed.push(typeof raw === 'string' ? (JSON.parse(raw) as RadioTrack) : (raw as RadioTrack));
      } catch { /* ignore malformed entry */ }
    }
    return parsed;
  }

  public async setHistory(roomId: string, tracks: RadioTrack[]): Promise<void> {
    await this.replaceList(radioHistoryKey(roomId), tracks.slice(-RADIO_HISTORY_MAX));
  }

  public async shiftQueueTrack(roomId: string): Promise<RadioTrack | null> {
    const raw = await this.writeClient.lpop<string>(radioQueueKey(roomId));
    if (!raw) return null;
    try {
      return typeof raw === 'string' ? (JSON.parse(raw) as RadioTrack) : (raw as RadioTrack);
    } catch { return null; }
  }

  public async removeQueueTrack(roomId: string, trackItemId: string): Promise<boolean> {
    const current = await this.getQueue(roomId);
    const next = current.filter((t) => t.id !== trackItemId);
    if (next.length === current.length) return false;
    await this.setQueue(roomId, next);
    return true;
  }

  public async addListener(roomId: string, userId: string): Promise<number> {
    const lKey = radioListenersKey(roomId);
    const p = this.writeClient.pipeline();
    p.sadd(lKey, userId);
    p.expire(lKey, RADIO_ROOM_TTL_SEC);
    p.scard(lKey);
    const results = (await p.exec()) as unknown[];
    return Number(results?.[2] ?? 0) || 0;
  }

  public async removeListener(roomId: string, userId: string): Promise<number> {
    const lKey = radioListenersKey(roomId);
    const p = this.writeClient.pipeline();
    p.srem(lKey, userId);
    p.scard(lKey);
    const results = (await p.exec()) as unknown[];
    return Number(results?.[1] ?? 0) || 0;
  }

  public async getListenerCount(roomId: string): Promise<number> {
    return Number(await this.writeClient.scard(radioListenersKey(roomId))) || 0;
  }

  public async listActiveRoomIds(offset: number, limit: number): Promise<string[]> {
    const ids = await this.writeClient.zrange<string[]>(RADIO_ACTIVE_ROOMS_KEY, offset, offset + limit - 1, { rev: true });
    return Array.isArray(ids) ? ids.map(String) : [];
  }

  public async setActiveRoomScore(roomId: string, listenerCount: number): Promise<void> {
    await this.writeClient.zadd(RADIO_ACTIVE_ROOMS_KEY, { score: listenerCount, member: roomId });
  }

  public async removeActiveRoom(roomId: string): Promise<void> {
    await this.writeClient.zrem(RADIO_ACTIVE_ROOMS_KEY, roomId);
  }

  public async consumeChatRateLimit(roomId: string, userId: string): Promise<boolean> {
    const key = radioChatRateKey(roomId, userId);
    const count = Number(await this.writeClient.incr(key)) || 1;
    if (count === 1) await this.writeClient.expire(key, RADIO_CHAT_RATE_WINDOW_SEC);
    return count <= RADIO_CHAT_RATE_MAX;
  }
}
