import { RadioRoomRecord, RadioTrack } from '@oomfy/shared';
import {
  RADIO_CHAT_RATE_MAX,
  RADIO_CHAT_RATE_WINDOW_SEC,
  RADIO_HISTORY_MAX,
  RADIO_QUEUE_MAX,
  RADIO_ROOM_TTL_SEC,
  RadioStatePort,
} from './RadioStatePort.js';

interface TimedEntry<T> {
  value: T;
  expiresAt: number;
}

export class InMemoryRadioStateAdapter implements RadioStatePort {
  private rooms = new Map<string, TimedEntry<RadioRoomRecord>>();
  private queues = new Map<string, TimedEntry<RadioTrack[]>>();
  private histories = new Map<string, TimedEntry<RadioTrack[]>>();
  private listeners = new Map<string, TimedEntry<Set<string>>>();
  private activeScores = new Map<string, number>();
  private chatRates = new Map<string, { count: number; expiresAt: number }>();

  private ttlMs = () => RADIO_ROOM_TTL_SEC * 1000;

  private pruneExpired(): void {
    const now = Date.now();
    for (const [k, v] of this.rooms.entries()) if (v.expiresAt <= now) this.rooms.delete(k);
    for (const [k, v] of this.queues.entries()) if (v.expiresAt <= now) this.queues.delete(k);
    for (const [k, v] of this.histories.entries()) if (v.expiresAt <= now) this.histories.delete(k);
    for (const [k, v] of this.listeners.entries()) if (v.expiresAt <= now) this.listeners.delete(k);
    for (const [k, v] of this.chatRates.entries()) if (v.expiresAt <= now) this.chatRates.delete(k);
  }

  public async saveRoom(room: RadioRoomRecord): Promise<void> {
    this.rooms.set(room.roomId, { value: structuredClone(room), expiresAt: Date.now() + this.ttlMs() });
  }

  public async getRoom(roomId: string): Promise<RadioRoomRecord | null> {
    this.pruneExpired();
    const entry = this.rooms.get(roomId);
    return entry ? structuredClone(entry.value) : null;
  }

  public async deleteRoomAllKeys(roomId: string): Promise<void> {
    this.rooms.delete(roomId);
    this.queues.delete(roomId);
    this.histories.delete(roomId);
    this.listeners.delete(roomId);
    this.activeScores.delete(roomId);
  }

  public async refreshRoomTtl(roomId: string): Promise<void> {
    const exp = Date.now() + this.ttlMs();
    const r = this.rooms.get(roomId); if (r) r.expiresAt = exp;
    const q = this.queues.get(roomId); if (q) q.expiresAt = exp;
    const h = this.histories.get(roomId); if (h) h.expiresAt = exp;
    const l = this.listeners.get(roomId); if (l) l.expiresAt = exp;
  }

  public async pushQueueTrack(roomId: string, track: RadioTrack): Promise<void> {
    await this.pushQueueTracks(roomId, [track]);
  }

  public async pushQueueTracks(roomId: string, tracks: RadioTrack[]): Promise<number> {
    if (tracks.length === 0) return 0;
    this.pruneExpired();
    const list = this.queues.get(roomId)?.value ?? [];
    const remaining = Math.max(0, RADIO_QUEUE_MAX - list.length);
    const toPush = tracks.slice(0, remaining);
    if (toPush.length > 0) {
      list.push(...toPush.map((t) => structuredClone(t)));
    }
    this.queues.set(roomId, { value: list, expiresAt: Date.now() + this.ttlMs() });
    return toPush.length;
  }

  public async getQueue(roomId: string): Promise<RadioTrack[]> {
    this.pruneExpired();
    return structuredClone(this.queues.get(roomId)?.value ?? []);
  }

  public async setQueue(roomId: string, tracks: RadioTrack[]): Promise<void> {
    this.pruneExpired();
    this.queues.set(roomId, { value: structuredClone(tracks), expiresAt: Date.now() + this.ttlMs() });
  }

  public async getHistory(roomId: string): Promise<RadioTrack[]> {
    this.pruneExpired();
    return structuredClone(this.histories.get(roomId)?.value ?? []);
  }

  public async setHistory(roomId: string, tracks: RadioTrack[]): Promise<void> {
    this.pruneExpired();
    this.histories.set(roomId, {
      value: structuredClone(tracks.slice(-RADIO_HISTORY_MAX)),
      expiresAt: Date.now() + this.ttlMs(),
    });
  }

  public async shiftQueueTrack(roomId: string): Promise<RadioTrack | null> {
    this.pruneExpired();
    const entry = this.queues.get(roomId);
    if (!entry || entry.value.length === 0) return null;
    const next = entry.value.shift() ?? null;
    entry.expiresAt = Date.now() + this.ttlMs();
    return next ? structuredClone(next) : null;
  }

  public async removeQueueTrack(roomId: string, trackItemId: string): Promise<boolean> {
    this.pruneExpired();
    const entry = this.queues.get(roomId);
    if (!entry) return false;
    const before = entry.value.length;
    entry.value = entry.value.filter((t) => t.id !== trackItemId);
    entry.expiresAt = Date.now() + this.ttlMs();
    return entry.value.length < before;
  }

  public async addListener(roomId: string, userId: string): Promise<number> {
    this.pruneExpired();
    const set = this.listeners.get(roomId)?.value ?? new Set<string>();
    set.add(userId);
    this.listeners.set(roomId, { value: set, expiresAt: Date.now() + this.ttlMs() });
    return set.size;
  }

  public async removeListener(roomId: string, userId: string): Promise<number> {
    this.pruneExpired();
    const entry = this.listeners.get(roomId);
    if (!entry) return 0;
    entry.value.delete(userId);
    entry.expiresAt = Date.now() + this.ttlMs();
    return entry.value.size;
  }

  public async getListenerCount(roomId: string): Promise<number> {
    this.pruneExpired();
    return this.listeners.get(roomId)?.value.size ?? 0;
  }

  public async listActiveRoomIds(offset: number, limit: number): Promise<string[]> {
    this.pruneExpired();
    return Array.from(this.activeScores.entries())
      .filter(([id]) => this.rooms.has(id))
      .sort((a, b) => b[1] - a[1])
      .slice(offset, offset + limit)
      .map(([id]) => id);
  }

  public async setActiveRoomScore(roomId: string, listenerCount: number): Promise<void> {
    this.activeScores.set(roomId, listenerCount);
  }

  public async removeActiveRoom(roomId: string): Promise<void> {
    this.activeScores.delete(roomId);
  }

  public async consumeChatRateLimit(roomId: string, userId: string): Promise<boolean> {
    const now = Date.now();
    const key = `${roomId}:${userId}`;
    const current = this.chatRates.get(key);
    if (!current || current.expiresAt <= now) {
      this.chatRates.set(key, { count: 1, expiresAt: now + RADIO_CHAT_RATE_WINDOW_SEC * 1000 });
      return true;
    }
    current.count += 1;
    return current.count <= RADIO_CHAT_RATE_MAX;
  }

  public clear(): void {
    this.rooms.clear();
    this.queues.clear();
    this.histories.clear();
    this.listeners.clear();
    this.activeScores.clear();
    this.chatRates.clear();
  }
}
