import { v4 as uuidv4 } from 'uuid';
import {
  RadioChatMessagePayload,
  RadioProvider,
  RadioReactionEmoji,
  RadioReactionPayload,
  RadioRoomRecord,
  RadioRoomState,
  RadioRoomSummary,
  RadioSessionSummary,
} from '@oomfy/shared';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, TooManyRequestsError } from '../../errors/AppError.js';
import { InMemoryRadioStateAdapter } from '../../infrastructure/radio/InMemoryRadioStateAdapter.js';
import { MongoRadioSummaryRepository } from '../../infrastructure/radio/MongoRadioSummaryRepository.js';
import { RadioStateRegistry } from '../../infrastructure/radio/RadioStateRegistry.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { RadioBroadcastBus } from './RadioBroadcastBus.js';
import { RadioLifecycleHelper } from './RadioLifecycleHelper.js';
import { computeNextTrackTransition, computePreviousTrackTransition } from './RadioPlaylistEngine.js';
import { RadioTrackResolver } from './RadioTrackResolver.js';

export interface RadioActor {
  id: string;
  username: string;
  name?: string;
}

export interface CreateRadioInput {
  title: string;
  description?: string;
  coverUrl?: string;
  initialTrackUrl?: string;
  initialTrackTitle?: string;
}

export class RadioService {
  private static store = () => RadioStateRegistry.get();

  private static async requireRoom(roomId: string): Promise<RadioRoomRecord> {
    const room = await this.store().getRoom(roomId);
    if (!room || room.status === 'ended') {
      throw new NotFoundError('La sala de radio no existe o ya finalizó.');
    }
    return room;
  }

  private static assertHost(room: RadioRoomRecord, userId: string): void {
    if (room.hostId !== userId) {
      throw new ForbiddenError('Solo el anfitrión de la radio puede controlar la reproducción o la cola.');
    }
  }

  private static syncTrackAdvanceTimer(room: RadioRoomRecord): void {
    if (room.status !== 'playing' || !room.currentTrack || room.currentTrack.durationMs <= 0) {
      RadioLifecycleHelper.cancelTrackAdvance(room.roomId);
      return;
    }
    const elapsedMs = Math.max(0, Date.now() - room.startedAt);
    const remainingMs = Math.max(0, room.currentTrack.durationMs - elapsedMs);
    const expectedTrackId = room.currentTrack.trackId;
    const expectedStartedAt = room.startedAt;
    RadioLifecycleHelper.scheduleTrackAdvance(room.roomId, remainingMs, async () => {
      const fresh = await this.store().getRoom(room.roomId);
      if (
        !fresh ||
        fresh.status !== 'playing' ||
        fresh.currentTrack?.trackId !== expectedTrackId ||
        fresh.startedAt !== expectedStartedAt
      ) return;
      await this.advanceQueueInternal(fresh, 'auto_advance');
    });
  }

  private static async publishRoomState(room: RadioRoomRecord, reason?: string): Promise<RadioRoomState> {
    const state = await RadioLifecycleHelper.hydrateRoomState(this.store(), room);
    RadioBroadcastBus.broadcastState(room.roomId, { room: state, serverTime: Date.now(), reason });
    return state;
  }

  private static async publishDirectory(): Promise<RadioRoomSummary[]> {
    const rooms = await this.listActiveRooms(12, 0);
    RadioBroadcastBus.broadcastRoomsDirectory(rooms);
    return rooms;
  }

  private static async applyTransitionAndPublish(
    room: RadioRoomRecord,
    result: { currentTrack: RadioRoomRecord['currentTrack']; queue: any[]; history: any[]; status: 'playing' | 'paused' },
    reason: string
  ): Promise<RadioRoomState> {
    const now = Date.now();
    room.currentTrack = result.currentTrack;
    room.status = result.status;
    room.startedAt = result.status === 'playing' && result.currentTrack ? now : 0;
    room.pausedAtMs = 0;
    if (result.currentTrack) room.tracksPlayedCount += 1;

    await Promise.all([
      this.store().setQueue(room.roomId, result.queue),
      this.store().setHistory(room.roomId, result.history),
      this.store().saveRoom(room),
    ]);
    this.syncTrackAdvanceTimer(room);
    const state = await this.publishRoomState(room, reason);
    await this.publishDirectory();
    return state;
  }

  private static async advanceQueueInternal(room: RadioRoomRecord, reason: string): Promise<RadioRoomState> {
    const [queue, history] = await Promise.all([
      this.store().getQueue(room.roomId),
      this.store().getHistory(room.roomId),
    ]);
    const result = computeNextTrackTransition({
      currentTrack: room.currentTrack,
      queue,
      history,
      isLoopEnabled: room.isLoopEnabled,
    });
    return this.applyTransitionAndPublish(room, result, reason);
  }

  public static async createRoom(host: RadioActor, input: CreateRadioInput): Promise<RadioRoomState> {
    const existingIds = await this.store().listActiveRoomIds(0, 50);
    for (const id of existingIds) {
      const existing = await this.store().getRoom(id);
      if (existing && existing.hostId === host.id && existing.status !== 'ended') {
        throw new ConflictError('Ya tienes una radio activa. Ciérrala antes de iniciar otra.');
      }
    }

    const member = await MongoMemberRepository.findById(host.id).catch(() => null);
    const resolvedTracks = input.initialTrackUrl?.trim()
      ? await RadioTrackResolver.resolveMany({
          urlOrId: input.initialTrackUrl,
          provider: 'youtube',
          title: input.initialTrackTitle,
          addedBy: host.id,
          addedByUsername: member?.username || host.username,
        })
      : [];
    const initialTrack = resolvedTracks[0] ?? null;
    const queuedTracks = resolvedTracks.slice(1);

    const now = Date.now();
    const roomId = uuidv4();
    const record: RadioRoomRecord = {
      roomId,
      hostId: host.id,
      hostUsername: member?.username || host.username,
      hostName: member?.name || host.name || host.username,
      hostIconUrl: member?.icon_url ?? null,
      title: input.title.trim(),
      description: input.description?.trim() || '',
      coverUrl: input.coverUrl?.trim() || initialTrack?.thumbnailUrl || null,
      status: initialTrack ? 'playing' : 'paused',
      createdAt: now,
      currentTrack: initialTrack,
      startedAt: initialTrack ? now : 0,
      pausedAtMs: 0,
      isLoopEnabled: false,
      peakListeners: 0,
      tracksPlayedCount: initialTrack ? 1 : 0,
    };

    await this.store().saveRoom(record);
    if (queuedTracks.length > 0) {
      await this.store().pushQueueTracks(roomId, queuedTracks);
    }
    await this.store().setActiveRoomScore(roomId, 0);
    this.syncTrackAdvanceTimer(record);

    const state = await RadioLifecycleHelper.hydrateRoomState(this.store(), record);
    await this.publishDirectory();
    return state;
  }

  public static async listActiveRooms(limit = 12, offset = 0): Promise<RadioRoomSummary[]> {
    const ids = await this.store().listActiveRoomIds(offset, limit);
    const summaries: RadioRoomSummary[] = [];
    for (const id of ids) {
      const room = await this.store().getRoom(id);
      if (!room || room.status === 'ended') {
        await this.store().removeActiveRoom(id);
        continue;
      }
      const state = await RadioLifecycleHelper.hydrateRoomState(this.store(), room);
      summaries.push(RadioLifecycleHelper.toDirectorySummary(state));
    }
    return summaries;
  }

  public static async getRoomState(roomId: string): Promise<RadioRoomState> {
    const room = await this.requireRoom(roomId);
    return RadioLifecycleHelper.hydrateRoomState(this.store(), room);
  }

  public static async joinRoom(roomId: string, userId: string, socketId: string): Promise<RadioRoomState> {
    const room = await this.requireRoom(roomId);
    RadioLifecycleHelper.trackSocketJoin(roomId, socketId, userId);
    if (room.hostId === userId) {
      RadioLifecycleHelper.cancelHostGrace(roomId);
    }

    const listenerCount = await this.store().addListener(roomId, userId);
    if (listenerCount > room.peakListeners) {
      room.peakListeners = listenerCount;
      await this.store().saveRoom(room);
    }
    await this.store().setActiveRoomScore(roomId, listenerCount);

    RadioBroadcastBus.broadcastListeners(roomId, { roomId, listenerCount, serverTime: Date.now() });
    await this.publishDirectory();
    return RadioLifecycleHelper.hydrateRoomState(this.store(), room);
  }

  public static async leaveRoom(roomId: string, userId: string, socketId: string, viaDisconnect = false): Promise<void> {
    RadioLifecycleHelper.untrackSocketLeave(roomId, socketId);
    const remainingUserSockets = RadioLifecycleHelper.countUserSocketsInRoom(roomId, userId);
    if (remainingUserSockets > 0) return;

    const room = await this.store().getRoom(roomId);
    if (!room || room.status === 'ended') return;

    const listenerCount = await this.store().removeListener(roomId, userId);
    await this.store().setActiveRoomScore(roomId, listenerCount);
    RadioBroadcastBus.broadcastListeners(roomId, { roomId, listenerCount, serverTime: Date.now() });
    await this.publishDirectory();

    if (viaDisconnect && room.hostId === userId) {
      RadioLifecycleHelper.scheduleHostGrace(roomId, async () => {
        if (RadioLifecycleHelper.countUserSocketsInRoom(roomId, userId) > 0) return;
        await this.endRoom(roomId, null, 'host_timeout');
      });
    }
  }

  public static async handleSocketDisconnected(socketId: string, userId: string): Promise<void> {
    const rooms = RadioLifecycleHelper.popSocketRooms(socketId);
    for (const roomId of rooms) {
      await this.leaveRoom(roomId, userId, socketId, true).catch(() => {});
    }
  }

  public static async heartbeat(roomId: string, userId: string): Promise<void> {
    const room = await this.requireRoom(roomId);
    this.assertHost(room, userId);
    await this.store().refreshRoomTtl(roomId);
  }

  public static async addTrackToQueue(
    roomId: string,
    actor: RadioActor,
    input: { urlOrId: string; provider?: RadioProvider; title?: string; durationMs?: number }
  ): Promise<RadioRoomState> {
    const { room } = await this.addTracksToQueue(roomId, actor, input);
    return room;
  }

  public static async addTracksToQueue(
    roomId: string,
    actor: RadioActor,
    input: { urlOrId: string; provider?: RadioProvider; title?: string; durationMs?: number }
  ): Promise<{ room: RadioRoomState; addedCount: number }> {
    const room = await this.requireRoom(roomId);
    this.assertHost(room, actor.id);

    const tracks = await RadioTrackResolver.resolveMany({
      ...input,
      addedBy: actor.id,
      addedByUsername: actor.username,
    });

    let addedCount = 0;
    if (!room.currentTrack && tracks.length > 0) {
      const [first, ...rest] = tracks;
      room.currentTrack = first;
      room.status = 'playing';
      room.startedAt = Date.now();
      room.pausedAtMs = 0;
      room.tracksPlayedCount += 1;
      await this.store().saveRoom(room);
      this.syncTrackAdvanceTimer(room);
      const queuedCount = rest.length > 0 ? await this.store().pushQueueTracks(roomId, rest) : 0;
      addedCount = 1 + queuedCount;
    } else {
      addedCount = await this.store().pushQueueTracks(roomId, tracks);
      if (tracks.length > 0 && addedCount === 0) {
        throw new BadRequestError('La cola alcanzó el límite máximo de canciones.');
      }
      await this.store().refreshRoomTtl(roomId);
    }

    const state = await this.publishRoomState(room, 'queue_add');
    await this.publishDirectory();
    return { room: state, addedCount };
  }

  public static async removeTrackFromQueue(roomId: string, userId: string, trackItemId: string): Promise<RadioRoomState> {
    const room = await this.requireRoom(roomId);
    this.assertHost(room, userId);
    const removed = await this.store().removeQueueTrack(roomId, trackItemId);
    if (!removed) throw new NotFoundError('La canción no existe en la cola.');
    return this.publishRoomState(room, 'queue_remove');
  }

  public static async play(roomId: string, userId: string): Promise<RadioRoomState> {
    const room = await this.requireRoom(roomId);
    this.assertHost(room, userId);
    if (!room.currentTrack) return this.advanceQueueInternal(room, 'play');

    if (room.status === 'paused') {
      room.startedAt = Date.now() - Math.max(0, room.pausedAtMs);
      room.pausedAtMs = 0;
      room.status = 'playing';
      await this.store().saveRoom(room);
      this.syncTrackAdvanceTimer(room);
    }
    return this.publishRoomState(room, 'play');
  }

  public static async pause(roomId: string, userId: string): Promise<RadioRoomState> {
    const room = await this.requireRoom(roomId);
    this.assertHost(room, userId);
    if (room.status === 'playing' && room.currentTrack) {
      room.pausedAtMs = Math.max(0, Date.now() - room.startedAt);
      room.status = 'paused';
      await this.store().saveRoom(room);
      this.syncTrackAdvanceTimer(room);
    }
    return this.publishRoomState(room, 'pause');
  }

  public static async skip(roomId: string, userId: string): Promise<RadioRoomState> {
    const room = await this.requireRoom(roomId);
    this.assertHost(room, userId);
    return this.advanceQueueInternal(room, 'skip');
  }

  public static async previous(roomId: string, userId: string): Promise<RadioRoomState> {
    const room = await this.requireRoom(roomId);
    this.assertHost(room, userId);
    const [queue, history] = await Promise.all([
      this.store().getQueue(room.roomId),
      this.store().getHistory(room.roomId),
    ]);
    const elapsedMs = room.status === 'playing' ? Math.max(0, Date.now() - room.startedAt) : room.pausedAtMs;
    const result = computePreviousTrackTransition({
      currentTrack: room.currentTrack,
      queue,
      history,
      isLoopEnabled: room.isLoopEnabled,
      elapsedMs,
    });
    return this.applyTransitionAndPublish(room, result, 'previous');
  }

  public static async toggleLoop(roomId: string, userId: string, enabled?: boolean): Promise<RadioRoomState> {
    const room = await this.requireRoom(roomId);
    this.assertHost(room, userId);
    room.isLoopEnabled = enabled !== undefined ? Boolean(enabled) : !room.isLoopEnabled;
    await this.store().saveRoom(room);
    const state = await this.publishRoomState(room, 'toggle_loop');
    await this.publishDirectory();
    return state;
  }

  public static async seek(roomId: string, userId: string, positionMs: number): Promise<RadioRoomState> {
    const room = await this.requireRoom(roomId);
    this.assertHost(room, userId);
    if (!room.currentTrack) throw new NotFoundError('No hay una pista activa para adelantar.');

    const clamped = Math.max(0, Math.round(positionMs));
    if (room.status === 'playing') {
      room.startedAt = Date.now() - clamped;
      room.pausedAtMs = 0;
    } else {
      room.pausedAtMs = clamped;
    }
    await this.store().saveRoom(room);
    this.syncTrackAdvanceTimer(room);
    return this.publishRoomState(room, 'seek');
  }

  public static async handleTrackEnded(roomId: string, userId: string, trackId: string): Promise<RadioRoomState> {
    const room = await this.requireRoom(roomId);
    this.assertHost(room, userId);
    if (!room.currentTrack || room.currentTrack.trackId !== trackId) {
      return RadioLifecycleHelper.hydrateRoomState(this.store(), room);
    }
    return this.advanceQueueInternal(room, 'track_ended');
  }

  public static async reportTrackDuration(roomId: string, userId: string, trackId: string, durationMs: number): Promise<void> {
    const room = await this.requireRoom(roomId);
    this.assertHost(room, userId);
    if (!room.currentTrack || room.currentTrack.trackId !== trackId || durationMs <= 0) return;
    if (room.currentTrack.durationMs > 0) return;

    room.currentTrack.durationMs = Math.round(durationMs);
    await this.store().saveRoom(room);
    this.syncTrackAdvanceTimer(room);
    await this.publishRoomState(room, 'duration_sync');
  }

  public static async endRoom(
    roomId: string,
    actorUserId: string | null,
    reason: RadioSessionSummary['reason'] = 'host_ended'
  ): Promise<RadioSessionSummary> {
    const room = await this.requireRoom(roomId);
    if (actorUserId !== null) this.assertHost(room, actorUserId);

    RadioLifecycleHelper.clearRoomTracking(roomId);
    room.status = 'ended';
    const summary = RadioLifecycleHelper.buildSummary(room, reason);
    await this.store().deleteRoomAllKeys(roomId);
    await MongoRadioSummaryRepository.save(summary);

    RadioBroadcastBus.broadcastEnded(roomId, { roomId, reason, serverTime: Date.now(), summary });
    await this.publishDirectory();
    return summary;
  }

  public static async sendChatMessage(roomId: string, actor: RadioActor, content: string): Promise<RadioChatMessagePayload> {
    await this.requireRoom(roomId);
    const allowed = await this.store().consumeChatRateLimit(roomId, actor.id);
    if (!allowed) {
      throw new TooManyRequestsError('Estás enviando mensajes muy rápido en el chat de la radio.');
    }
    const member = await MongoMemberRepository.findById(actor.id).catch(() => null);
    const payload: RadioChatMessagePayload = {
      id: uuidv4(),
      roomId,
      userId: actor.id,
      username: member?.username || actor.username,
      name: member?.name || actor.name || actor.username,
      iconUrl: member?.icon_url ?? null,
      content: content.trim(),
      createdAt: new Date().toISOString(),
    };
    RadioBroadcastBus.broadcastChat(roomId, payload);
    return payload;
  }

  public static async sendReaction(roomId: string, actor: RadioActor, emoji: RadioReactionEmoji): Promise<RadioReactionPayload> {
    await this.requireRoom(roomId);
    const payload: RadioReactionPayload = {
      id: uuidv4(),
      roomId,
      userId: actor.id,
      username: actor.username,
      emoji,
      createdAt: Date.now(),
    };
    RadioBroadcastBus.broadcastReaction(roomId, payload);
    return payload;
  }

  public static resetForTests(): void {
    RadioLifecycleHelper.resetForTests();
    const adapter = this.store();
    if (adapter instanceof InMemoryRadioStateAdapter) {
      adapter.clear();
    }
  }
}
