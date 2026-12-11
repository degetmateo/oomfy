import { useCallback, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  RadioChatMessagePayload,
  RadioEndedPayload,
  RadioListenersEventPayload,
  RadioReactionEmoji,
  RadioReactionPayload,
  RadioRoomState,
  RadioRoomSummary,
  RadioRoomsUpdatedPayload,
  RadioStateEventPayload,
} from '@oomfy/shared';
import { ApiClient } from '../services/api.js';
import { SocketClient } from '../services/socket.js';
import { useAuthStore } from '../stores/authStore.js';
import { useRadioStore } from '../stores/radioStore.js';
import { useToastStore } from '../stores/toastStore.js';

interface SocketAckRes {
  ok: boolean;
  error?: string;
  serverTime?: number;
  room?: RadioRoomState;
}

export function useRadioController(enabled: boolean) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const currentUser = useAuthStore((s) => s.user);
  const {
    activeRooms,
    currentRoom,
    isTunedIn,
    setActiveRooms,
    setCurrentRoom,
    updateListenerCount,
    setTunedIn,
    appendChatMessage,
    pushReaction,
    pruneReaction,
    setError,
    resetRoom,
  } = useRadioStore();

  const { isLoading } = useQuery<{ success: boolean; data: RadioRoomSummary[]; serverTime?: number }>({
    queryKey: ['active-radios'],
    queryFn: async () => {
      const res = await ApiClient.get<{ success: boolean; data: RadioRoomSummary[]; serverTime?: number }>('/radios?limit=12');
      if (Array.isArray(res?.data)) {
        setActiveRooms(res.data.filter((r) => Boolean(r?.roomId)), res.serverTime);
      }
      return res;
    },
    enabled,
    staleTime: 25_000,
    refetchInterval: enabled ? 45_000 : false,
  });

  useEffect(() => {
    if (!enabled || !isAuthenticated || !currentUser?.id) return;
    const socket = SocketClient.getSocket();

    const onRoomsUpdated = (p: RadioRoomsUpdatedPayload) => {
      if (Array.isArray(p?.rooms)) setActiveRooms(p.rooms, p.serverTime);
    };
    const onStateUpdated = (p: RadioStateEventPayload) => {
      if (p?.room?.roomId) setCurrentRoom(p.room, p.serverTime);
    };
    const onListenersUpdated = (p: RadioListenersEventPayload) => {
      if (p?.roomId) updateListenerCount(p.roomId, p.listenerCount, p.serverTime);
    };
    const onChatMessage = (m: RadioChatMessagePayload) => {
      if (m?.id && useRadioStore.getState().currentRoom?.roomId === m.roomId) appendChatMessage(m);
    };
    const onReaction = (r: RadioReactionPayload) => {
      if (r?.id && useRadioStore.getState().currentRoom?.roomId === r.roomId) {
        pushReaction(r);
        setTimeout(() => pruneReaction(r.id), 2200);
      }
    };
    const onEnded = (p: RadioEndedPayload) => {
      const active = useRadioStore.getState().currentRoom;
      if (active?.roomId === p?.roomId) {
        resetRoom();
        useToastStore.getState().showToast('La transmisión de radio ha finalizado.');
      }
    };

    socket.on('radio:rooms_updated', onRoomsUpdated);
    socket.on('radio:state_updated', onStateUpdated);
    socket.on('radio:listeners_updated', onListenersUpdated);
    socket.on('radio:chat_message', onChatMessage);
    socket.on('radio:reaction', onReaction);
    socket.on('radio:ended', onEnded);

    return () => {
      socket.off('radio:rooms_updated', onRoomsUpdated);
      socket.off('radio:state_updated', onStateUpdated);
      socket.off('radio:listeners_updated', onListenersUpdated);
      socket.off('radio:chat_message', onChatMessage);
      socket.off('radio:reaction', onReaction);
      socket.off('radio:ended', onEnded);
    };
  }, [enabled, isAuthenticated, currentUser?.id, setActiveRooms, setCurrentRoom, updateListenerCount, appendChatMessage, pushReaction, pruneReaction, resetRoom]);

  const isHost = Boolean(currentUser?.id && currentRoom?.hostId === currentUser.id);
  const currentRoomId = currentRoom?.roomId;

  useEffect(() => {
    if (!enabled || !isAuthenticated || !isHost || !currentRoomId) return;
    const timer = window.setInterval(() => {
      const socket = SocketClient.getSocket();
      if (socket.connected) socket.emit('radio:heartbeat', { roomId: currentRoomId });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [enabled, isAuthenticated, isHost, currentRoomId]);

  useEffect(() => {
    if (!enabled || isAuthenticated || !isTunedIn || !currentRoomId) return;
    const pollTimer = window.setInterval(async () => {
      try {
        const res = await ApiClient.get<{ success: boolean; data: RadioRoomState; serverTime?: number }>(`/radios/${currentRoomId}`);
        if (res?.data) setCurrentRoom(res.data, res.serverTime);
      } catch {
        resetRoom();
      }
    }, 10_000);
    return () => window.clearInterval(pollTimer);
  }, [enabled, isAuthenticated, isTunedIn, currentRoomId, setCurrentRoom, resetRoom]);

  const emitAck = useCallback(<T extends SocketAckRes>(event: string, payload: Record<string, unknown>) => {
    return new Promise<T>((resolve, reject) => {
      const socket = SocketClient.getSocket();
      socket.emit(event, payload, (res: T) => {
        if (!res?.ok) reject(new Error(res?.error || 'Error de radio.'));
        else resolve(res);
      });
    });
  }, []);

  const tuneIn = useCallback(async (roomId: string) => {
    try {
      setError(null);
      if (isAuthenticated && SocketClient.isConnected()) {
        const res = await emitAck<SocketAckRes>('radio:join', { roomId });
        if (res.room) setCurrentRoom(res.room, res.serverTime);
      } else {
        const res = await ApiClient.get<{ success: boolean; data: RadioRoomState; serverTime?: number }>(`/radios/${roomId}`);
        if (res?.data) setCurrentRoom(res.data, res.serverTime);
        if (isAuthenticated && SocketClient.getSocket().connected) {
          SocketClient.getSocket().emit('radio:join', { roomId });
        }
      }
      setTunedIn(true);
    } catch (err: any) {
      setError(err?.message || 'No se pudo sintonizar la radio.');
    }
  }, [isAuthenticated, emitAck, setCurrentRoom, setTunedIn, setError]);

  const leaveRoom = useCallback(() => {
    const roomId = useRadioStore.getState().currentRoom?.roomId;
    if (roomId && isAuthenticated) {
      SocketClient.getSocket().emit('radio:leave', { roomId });
    }
    resetRoom();
  }, [isAuthenticated, resetRoom]);

  const createRoom = useCallback(async (input: { title: string; description?: string; initialTrackUrl?: string }) => {
    const res = await ApiClient.post<{ success: boolean; data: RadioRoomState; serverTime?: number }>('/radios', input);
    if (res?.data) {
      setCurrentRoom(res.data, res.serverTime);
      setTunedIn(true);
      if (SocketClient.getSocket().connected) {
        SocketClient.getSocket().emit('radio:join', { roomId: res.data.roomId }, (ackRes: SocketAckRes) => {
          if (ackRes?.ok && ackRes.room) setCurrentRoom(ackRes.room, ackRes.serverTime);
        });
      }
    }
    return res?.data;
  }, [setCurrentRoom, setTunedIn]);

  const runHostAction = useCallback(async (socketEvent: string, restEndpoint: string, method: 'POST' | 'DELETE', body?: Record<string, unknown>) => {
    const roomId = useRadioStore.getState().currentRoom?.roomId;
    if (!roomId) return;
    if (SocketClient.isConnected()) {
      const res = await emitAck<SocketAckRes>(socketEvent, { roomId, ...(body || {}) });
      if (res.room) setCurrentRoom(res.room, res.serverTime);
      return;
    }
    const res = method === 'POST'
      ? await ApiClient.post<{ success: boolean; data: RadioRoomState; serverTime?: number }>(restEndpoint, body || {})
      : await ApiClient.delete<{ success: boolean; data: RadioRoomState; serverTime?: number }>(restEndpoint);
    if (res?.data) setCurrentRoom(res.data, res.serverTime);
  }, [emitAck, setCurrentRoom]);

  const endRoom = useCallback(async () => {
    const roomId = useRadioStore.getState().currentRoom?.roomId;
    if (!roomId) return;
    if (SocketClient.isConnected()) {
      await emitAck('radio:end', { roomId });
    } else {
      await ApiClient.delete(`/radios/${roomId}`);
    }
    resetRoom();
  }, [emitAck, resetRoom]);

  const sendChat = useCallback(async (content: string) => {
    const roomId = useRadioStore.getState().currentRoom?.roomId;
    if (!roomId) return;
    await emitAck('radio:chat_message', { roomId, content });
  }, [emitAck]);

  const sendReaction = useCallback((emoji: RadioReactionEmoji) => {
    const roomId = useRadioStore.getState().currentRoom?.roomId;
    if (!roomId || !isAuthenticated) return;
    SocketClient.getSocket().emit('radio:reaction', { roomId, emoji });
  }, [isAuthenticated]);

  const reportTrackEnded = useCallback((trackId: string) => {
    const roomId = useRadioStore.getState().currentRoom?.roomId;
    if (!roomId || !isHost) return;
    SocketClient.getSocket().emit('radio:track_ended', { roomId, trackId });
  }, [isHost]);

  const reportDuration = useCallback((trackId: string, durationMs: number) => {
    const roomId = useRadioStore.getState().currentRoom?.roomId;
    if (!roomId || !isHost || durationMs <= 0) return;
    SocketClient.getSocket().emit('radio:report_duration', { roomId, trackId, durationMs });
  }, [isHost]);

  return {
    activeRooms,
    currentRoom,
    isTunedIn,
    isHost,
    isLoading,
    isAuthenticated,
    createRoom,
    tuneIn,
    leaveRoom,
    endRoom,
    addTrack: (urlOrId: string, title?: string) =>
      runHostAction('radio:queue_add', `/radios/${currentRoomId}/queue`, 'POST', { urlOrId, provider: 'youtube', title }),
    removeTrack: (itemId: string) =>
      runHostAction('radio:queue_remove', `/radios/${currentRoomId}/queue/${itemId}`, 'DELETE', { itemId }),
    play: () => runHostAction('radio:play', `/radios/${currentRoomId}/control`, 'POST', { action: 'play' }),
    pause: () => runHostAction('radio:pause', `/radios/${currentRoomId}/control`, 'POST', { action: 'pause' }),
    skip: () => runHostAction('radio:skip', `/radios/${currentRoomId}/control`, 'POST', { action: 'skip' }),
    seek: (positionMs: number) =>
      runHostAction('radio:seek', `/radios/${currentRoomId}/control`, 'POST', { action: 'seek', positionMs }),
    sendChat,
    sendReaction,
    reportTrackEnded,
    reportDuration,
  };
}
