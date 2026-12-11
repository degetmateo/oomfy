import {
  RadioChatMessagePayload,
  RadioEndedPayload,
  RadioListenersEventPayload,
  RadioReactionPayload,
  RadioRoomSummary,
  RadioRoomsUpdatedPayload,
  RadioStateEventPayload,
} from '@oomfy/shared';
import { SocketGateway } from '../../socket/SocketGateway.js';

export const radioSocketRoom = (roomId: string) => `radio:${roomId}`;

/**
 * Canal de difusión en tiempo real desacoplado para permitir escalar con Redis Pub/Sub adapter sin tocar RadioService.
 */
export class RadioBroadcastBus {
  public static broadcastState(roomId: string, payload: RadioStateEventPayload): void {
    SocketGateway.emitToRoom(radioSocketRoom(roomId), 'radio:state_updated', payload);
  }

  public static broadcastListeners(roomId: string, payload: RadioListenersEventPayload): void {
    SocketGateway.emitToRoom(radioSocketRoom(roomId), 'radio:listeners_updated', payload);
  }

  public static broadcastRoomsDirectory(rooms: RadioRoomSummary[]): void {
    const payload: RadioRoomsUpdatedPayload = { rooms, serverTime: Date.now() };
    SocketGateway.emitAll('radio:rooms_updated', payload);
  }

  public static broadcastChat(roomId: string, payload: RadioChatMessagePayload): void {
    SocketGateway.emitToRoom(radioSocketRoom(roomId), 'radio:chat_message', payload);
  }

  public static broadcastReaction(roomId: string, payload: RadioReactionPayload): void {
    SocketGateway.emitToRoom(radioSocketRoom(roomId), 'radio:reaction', payload);
  }

  public static broadcastEnded(roomId: string, payload: RadioEndedPayload): void {
    SocketGateway.emitToRoom(radioSocketRoom(roomId), 'radio:ended', payload);
  }
}
