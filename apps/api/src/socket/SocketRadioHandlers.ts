import { Socket } from 'socket.io';
import {
  AddRadioTrackSchema,
  CreateRadioSchema,
  RadioChatMessageSchema,
  RadioReactionSchema,
  RadioRoomIdParamSchema,
  RadioSeekSchema,
  RadioToggleLoopSchema,
} from '@oomfy/shared';
import { radioSocketRoom } from '../services/radio/RadioBroadcastBus.js';
import { RadioActor, RadioService } from '../services/radio/RadioService.js';

type SocketAck = (res: { ok: boolean; error?: string; serverTime?: number; [key: string]: unknown }) => void;

function replyAck(ack: unknown, payload: { ok: boolean; error?: string; [key: string]: unknown }): void {
  if (typeof ack === 'function') (ack as SocketAck)({ serverTime: Date.now(), ...payload });
}

function parseRoomId(raw: unknown): string {
  return RadioRoomIdParamSchema.parse({ roomId: raw }).roomId;
}

export function registerRadioSocketHandlers(
  socket: Socket,
  user: RadioActor,
  isWithinSocketQuota: (s: Socket) => boolean
): void {
  const handle = async (ack: unknown, fn: () => Promise<Record<string, unknown> | void>) => {
    try {
      if (!isWithinSocketQuota(socket)) {
        return replyAck(ack, { ok: false, error: 'Demasiados eventos en poco tiempo.' });
      }
      const data = (await fn()) || {};
      replyAck(ack, { ok: true, ...data });
    } catch (err: any) {
      replyAck(ack, { ok: false, error: err?.message || 'Error en operación de radio.' });
    }
  };

  socket.on('radio:create', (payload: unknown, ack?: SocketAck) =>
    void handle(ack, async () => {
      const parsed = CreateRadioSchema.parse(payload ?? {});
      const room = await RadioService.createRoom(user, parsed);
      socket.join(radioSocketRoom(room.roomId));
      const joined = await RadioService.joinRoom(room.roomId, user.id, socket.id);
      return { room: joined };
    })
  );

  socket.on('radio:join', (payload: { roomId?: string }, ack?: SocketAck) =>
    void handle(ack, async () => {
      const roomId = parseRoomId(payload?.roomId);
      socket.join(radioSocketRoom(roomId));
      const room = await RadioService.joinRoom(roomId, user.id, socket.id);
      return { room };
    })
  );

  socket.on('radio:leave', (payload: { roomId?: string }, ack?: SocketAck) =>
    void handle(ack, async () => {
      const roomId = parseRoomId(payload?.roomId);
      socket.leave(radioSocketRoom(roomId));
      await RadioService.leaveRoom(roomId, user.id, socket.id, false);
    })
  );

  socket.on('radio:heartbeat', (payload: { roomId?: string }, ack?: SocketAck) =>
    void handle(ack, async () => {
      const roomId = parseRoomId(payload?.roomId);
      await RadioService.heartbeat(roomId, user.id);
    })
  );

  socket.on('radio:queue_add', (payload: { roomId?: string } & Record<string, unknown>, ack?: SocketAck) =>
    void handle(ack, async () => {
      const roomId = parseRoomId(payload?.roomId);
      const parsed = AddRadioTrackSchema.parse(payload ?? {});
      const { room, addedCount } = await RadioService.addTracksToQueue(roomId, user, parsed);
      return { room, addedCount };
    })
  );

  socket.on('radio:queue_remove', (payload: { roomId?: string; itemId?: string }, ack?: SocketAck) =>
    void handle(ack, async () => {
      const roomId = parseRoomId(payload?.roomId);
      const itemId = typeof payload?.itemId === 'string' ? payload.itemId : '';
      const room = await RadioService.removeTrackFromQueue(roomId, user.id, itemId);
      return { room };
    })
  );

  socket.on('radio:play', (payload: { roomId?: string }, ack?: SocketAck) =>
    void handle(ack, async () => ({ room: await RadioService.play(parseRoomId(payload?.roomId), user.id) }))
  );

  socket.on('radio:pause', (payload: { roomId?: string }, ack?: SocketAck) =>
    void handle(ack, async () => ({ room: await RadioService.pause(parseRoomId(payload?.roomId), user.id) }))
  );

  socket.on('radio:skip', (payload: { roomId?: string }, ack?: SocketAck) =>
    void handle(ack, async () => ({ room: await RadioService.skip(parseRoomId(payload?.roomId), user.id) }))
  );

  socket.on('radio:previous', (payload: { roomId?: string }, ack?: SocketAck) =>
    void handle(ack, async () => ({ room: await RadioService.previous(parseRoomId(payload?.roomId), user.id) }))
  );

  socket.on('radio:toggle_loop', (payload: { roomId?: string; enabled?: boolean }, ack?: SocketAck) =>
    void handle(ack, async () => {
      const roomId = parseRoomId(payload?.roomId);
      const { enabled } = RadioToggleLoopSchema.parse({ enabled: payload?.enabled });
      return { room: await RadioService.toggleLoop(roomId, user.id, enabled) };
    })
  );

  socket.on('radio:seek', (payload: { roomId?: string; positionMs?: number }, ack?: SocketAck) =>
    void handle(ack, async () => {
      const roomId = parseRoomId(payload?.roomId);
      const { positionMs } = RadioSeekSchema.parse({ positionMs: payload?.positionMs });
      return { room: await RadioService.seek(roomId, user.id, positionMs) };
    })
  );

  socket.on('radio:track_ended', (payload: { roomId?: string; trackId?: string }, ack?: SocketAck) =>
    void handle(ack, async () => {
      const roomId = parseRoomId(payload?.roomId);
      const trackId = typeof payload?.trackId === 'string' ? payload.trackId : '';
      return { room: await RadioService.handleTrackEnded(roomId, user.id, trackId) };
    })
  );

  socket.on('radio:report_duration', (payload: { roomId?: string; trackId?: string; durationMs?: number }) =>
    void handle(undefined, async () => {
      const roomId = parseRoomId(payload?.roomId);
      const trackId = typeof payload?.trackId === 'string' ? payload.trackId : '';
      const durationMs = Number(payload?.durationMs) || 0;
      await RadioService.reportTrackDuration(roomId, user.id, trackId, durationMs);
    })
  );

  socket.on('radio:end', (payload: { roomId?: string }, ack?: SocketAck) =>
    void handle(ack, async () => ({ summary: await RadioService.endRoom(parseRoomId(payload?.roomId), user.id, 'host_ended') }))
  );

  socket.on('radio:chat_message', (payload: { roomId?: string; content?: string }, ack?: SocketAck) =>
    void handle(ack, async () => {
      const roomId = parseRoomId(payload?.roomId);
      const { content } = RadioChatMessageSchema.parse({ content: payload?.content });
      return { message: await RadioService.sendChatMessage(roomId, user, content) };
    })
  );

  socket.on('radio:reaction', (payload: { roomId?: string; emoji?: string }, ack?: SocketAck) =>
    void handle(ack, async () => {
      const roomId = parseRoomId(payload?.roomId);
      const { emoji } = RadioReactionSchema.parse({ emoji: payload?.emoji });
      return { reaction: await RadioService.sendReaction(roomId, user, emoji) };
    })
  );
}
