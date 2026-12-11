import { RadioRoomRecord, RadioRoomState, RadioRoomSummary, RadioSessionSummary } from '@oomfy/shared';
import { RadioStatePort } from '../../infrastructure/radio/RadioStatePort.js';

export class RadioLifecycleHelper {
  public static HOST_DISCONNECT_GRACE_MS = 240_000; // 4 minutos de gracia antes de cerrar sala huérfana

  private static roomSockets = new Map<string, Map<string, string>>(); // roomId -> (socketId -> userId)
  private static socketRooms = new Map<string, Set<string>>(); // socketId -> Set<roomId>
  private static hostGraceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private static trackAdvanceTimers = new Map<string, ReturnType<typeof setTimeout>>();

  public static trackSocketJoin(roomId: string, socketId: string, userId: string): void {
    if (!socketId) return;
    let bySocket = this.roomSockets.get(roomId);
    if (!bySocket) {
      bySocket = new Map<string, string>();
      this.roomSockets.set(roomId, bySocket);
    }
    bySocket.set(socketId, userId);

    let joined = this.socketRooms.get(socketId);
    if (!joined) {
      joined = new Set<string>();
      this.socketRooms.set(socketId, joined);
    }
    joined.add(roomId);
  }

  public static untrackSocketLeave(roomId: string, socketId: string): string | null {
    if (!socketId) return null;
    const bySocket = this.roomSockets.get(roomId);
    const uid = bySocket?.get(socketId) ?? null;
    bySocket?.delete(socketId);
    if (bySocket && bySocket.size === 0) this.roomSockets.delete(roomId);

    const joined = this.socketRooms.get(socketId);
    joined?.delete(roomId);
    if (joined && joined.size === 0) this.socketRooms.delete(socketId);
    return uid;
  }

  public static popSocketRooms(socketId: string): string[] {
    const rooms = Array.from(this.socketRooms.get(socketId) ?? []);
    this.socketRooms.delete(socketId);
    return rooms;
  }

  public static countUserSocketsInRoom(roomId: string, userId: string): number {
    const bySocket = this.roomSockets.get(roomId);
    if (!bySocket) return 0;
    let count = 0;
    for (const uid of bySocket.values()) if (uid === userId) count += 1;
    return count;
  }

  public static clearRoomTracking(roomId: string): void {
    const bySocket = this.roomSockets.get(roomId);
    if (bySocket) {
      for (const sid of bySocket.keys()) {
        const set = this.socketRooms.get(sid);
        set?.delete(roomId);
        if (set && set.size === 0) this.socketRooms.delete(sid);
      }
      this.roomSockets.delete(roomId);
    }
    this.clearRoomTimers(roomId);
  }

  public static cancelHostGrace(roomId: string): void {
    const timer = this.hostGraceTimers.get(roomId);
    if (timer) {
      clearTimeout(timer);
      this.hostGraceTimers.delete(roomId);
    }
  }

  public static scheduleHostGrace(roomId: string, onExpire: () => Promise<void>): void {
    this.cancelHostGrace(roomId);
    const timer = setTimeout(() => {
      this.hostGraceTimers.delete(roomId);
      void onExpire().catch(() => {});
    }, this.HOST_DISCONNECT_GRACE_MS);
    this.hostGraceTimers.set(roomId, timer);
  }

  public static cancelTrackAdvance(roomId: string): void {
    const timer = this.trackAdvanceTimers.get(roomId);
    if (timer) {
      clearTimeout(timer);
      this.trackAdvanceTimers.delete(roomId);
    }
  }

  public static scheduleTrackAdvance(roomId: string, remainingMs: number, onAdvance: () => Promise<void>): void {
    this.cancelTrackAdvance(roomId);
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) return;
    const clampedMs = Math.min(remainingMs + 400, 12 * 3600 * 1000);
    const timer = setTimeout(() => {
      this.trackAdvanceTimers.delete(roomId);
      void onAdvance().catch(() => {});
    }, clampedMs);
    this.trackAdvanceTimers.set(roomId, timer);
  }

  public static clearRoomTimers(roomId: string): void {
    this.cancelHostGrace(roomId);
    this.cancelTrackAdvance(roomId);
  }

  public static buildSummary(room: RadioRoomRecord, reason: RadioSessionSummary['reason']): RadioSessionSummary {
    const endedAtMs = Date.now();
    return {
      roomId: room.roomId,
      hostId: room.hostId,
      hostUsername: room.hostUsername,
      title: room.title,
      createdAt: new Date(room.createdAt).toISOString(),
      endedAt: new Date(endedAtMs).toISOString(),
      durationMs: Math.max(0, endedAtMs - room.createdAt),
      peakListeners: room.peakListeners,
      tracksPlayedCount: room.tracksPlayedCount,
      reason,
    };
  }

  public static async hydrateRoomState(store: RadioStatePort, room: RadioRoomRecord): Promise<RadioRoomState> {
    const [queue, history, listenerCount] = await Promise.all([
      store.getQueue(room.roomId),
      store.getHistory(room.roomId),
      store.getListenerCount(room.roomId),
    ]);
    return { ...room, queue, listenerCount, historyCount: history.length };
  }

  public static toDirectorySummary(state: RadioRoomState): RadioRoomSummary {
    return {
      roomId: state.roomId,
      hostId: state.hostId,
      hostUsername: state.hostUsername,
      hostName: state.hostName,
      hostIconUrl: state.hostIconUrl,
      title: state.title,
      description: state.description,
      coverUrl: state.coverUrl,
      status: state.status,
      createdAt: state.createdAt,
      currentTrack: state.currentTrack,
      startedAt: state.startedAt,
      pausedAtMs: state.pausedAtMs,
      isLoopEnabled: state.isLoopEnabled,
      listenerCount: state.listenerCount,
      queueLength: state.queue.length,
    };
  }

  public static resetForTests(): void {
    for (const t of this.hostGraceTimers.values()) clearTimeout(t);
    for (const t of this.trackAdvanceTimers.values()) clearTimeout(t);
    this.hostGraceTimers.clear();
    this.trackAdvanceTimers.clear();
    this.roomSockets.clear();
    this.socketRooms.clear();
  }
}
