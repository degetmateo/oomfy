import { useCallback, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
import { generateIdempotencyKey, withIdempotencyKey } from '../utils/idempotencyKey.js';
import { useAuthStore } from '../stores/authStore.js';
import { useRadioStore } from '../stores/radioStore.js';
import { useToastStore } from '../stores/toastStore.js';

interface SocketAckRes {
  ok: boolean;
  error?: string;
  serverTime?: number;
  room?: RadioRoomState;
  addedCount?: number;
}

const SOCKET_ACK_TIMEOUT_MS = 12000;

export function useRadioSyncLifecycle(enabled: boolean): void {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const currentUser = useAuthStore((s) => s.user);
  const activeEnabled = Boolean(enabled && isAuthenticated && currentUser?.id);

  const currentRoomId = useRadioStore((s) => s.currentRoom?.roomId);
  const currentHostId = useRadioStore((s) => s.currentRoom?.hostId);
  const setActiveRooms = useRadioStore((s) => s.setActiveRooms);
  const setCurrentRoom = useRadioStore((s) => s.setCurrentRoom);
  const updateListenerCount = useRadioStore((s) => s.updateListenerCount);
  const appendChatMessage = useRadioStore((s) => s.appendChatMessage);
  const pushReaction = useRadioStore((s) => s.pushReaction);
  const pruneReaction = useRadioStore((s) => s.pruneReaction);
  const setLoadingRooms = useRadioStore((s) => s.setLoadingRooms);
  const resetRoom = useRadioStore((s) => s.resetRoom);
  const resetAll = useRadioStore((s) => s.resetAll);

  const { isLoading } = useQuery<{ success: boolean; data: RadioRoomSummary[]; serverTime?: number }>({
    queryKey: ['active-radios'],
    queryFn: async () => {
      const res = await ApiClient.get<{ success: boolean; data: RadioRoomSummary[]; serverTime?: number }>('/radios?limit=12');
      if (Array.isArray(res?.data)) {
        setActiveRooms(res.data.filter((r) => Boolean(r?.roomId)), res.serverTime);
      }
      return res;
    },
    enabled: activeEnabled,
    staleTime: 25_000,
    refetchInterval: activeEnabled ? 45_000 : false,
  });

  useEffect(() => {
    if (!activeEnabled) return;
    setLoadingRooms(isLoading);
  }, [activeEnabled, isLoading, setLoadingRooms]);

  useEffect(() => {
    if (!isAuthenticated || !currentUser?.id) {
      resetAll();
      return;
    }
    if (!activeEnabled) return;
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
    const onConnect = () => {
      const state = useRadioStore.getState();
      if (state.isTunedIn && state.currentRoom?.roomId) {
        socket.emit('radio:join', { roomId: state.currentRoom.roomId }, (ack?: SocketAckRes) => {
          if (ack?.ok && ack.room) setCurrentRoom(ack.room, ack.serverTime);
        });
      }
    };

    socket.on('radio:rooms_updated', onRoomsUpdated);
    socket.on('radio:state_updated', onStateUpdated);
    socket.on('radio:listeners_updated', onListenersUpdated);
    socket.on('radio:chat_message', onChatMessage);
    socket.on('radio:reaction', onReaction);
    socket.on('radio:ended', onEnded);
    socket.on('connect', onConnect);

    return () => {
      socket.off('radio:rooms_updated', onRoomsUpdated);
      socket.off('radio:state_updated', onStateUpdated);
      socket.off('radio:listeners_updated', onListenersUpdated);
      socket.off('radio:chat_message', onChatMessage);
      socket.off('radio:reaction', onReaction);
      socket.off('radio:ended', onEnded);
      socket.off('connect', onConnect);
    };
  }, [
    activeEnabled,
    isAuthenticated,
    currentUser?.id,
    setActiveRooms,
    setCurrentRoom,
    updateListenerCount,
    appendChatMessage,
    pushReaction,
    pruneReaction,
    resetRoom,
    resetAll,
  ]);

  const isHost = Boolean(currentUser?.id && currentHostId === currentUser.id);

  useEffect(() => {
    if (!activeEnabled || !isHost || !currentRoomId) return;
    const timer = window.setInterval(() => {
      const socket = SocketClient.getSocket();
      if (socket.connected) socket.emit('radio:heartbeat', { roomId: currentRoomId });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [activeEnabled, isHost, currentRoomId]);
}

export function useRadioActions() {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const currentUser = useAuthStore((s) => s.user);
  const activeRooms = useRadioStore((s) => s.activeRooms);
  const currentRoom = useRadioStore((s) => s.currentRoom);
  const isTunedIn = useRadioStore((s) => s.isTunedIn);
  const isLoading = useRadioStore((s) => s.isLoadingRooms);
  const setCurrentRoom = useRadioStore((s) => s.setCurrentRoom);
  const setTunedIn = useRadioStore((s) => s.setTunedIn);
  const setError = useRadioStore((s) => s.setError);
  const resetRoom = useRadioStore((s) => s.resetRoom);

  const isHost = Boolean(currentUser?.id && currentRoom?.hostId === currentUser.id);
  const currentRoomId = currentRoom?.roomId;

  const emitAck = useCallback(<T extends SocketAckRes>(event: string, payload: Record<string, unknown>) => {
    return new Promise<T>((resolve, reject) => {
      const socket = SocketClient.getSocket();
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('Tiempo de espera agotado en la radio.'));
      }, SOCKET_ACK_TIMEOUT_MS);

      socket.emit(event, payload, (res: T) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!res?.ok) reject(new Error(res?.error || 'Error de radio.'));
        else resolve(res);
      });
    });
  }, []);

  const refreshRooms = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['active-radios'] });
  }, [queryClient]);

  const tuneIn = useCallback(
    async (roomId: string) => {
      try {
        setError(null);
        if (isAuthenticated && SocketClient.isConnected()) {
          try {
            const res = await emitAck<SocketAckRes>('radio:join', { roomId });
            if (res.room) setCurrentRoom(res.room, res.serverTime);
          } catch {
            const res = await ApiClient.get<{ success: boolean; data: RadioRoomState; serverTime?: number }>(
              `/radios/${roomId}`
            );
            if (res?.data) setCurrentRoom(res.data, res.serverTime);
          }
        } else {
          const res = await ApiClient.get<{ success: boolean; data: RadioRoomState; serverTime?: number }>(
            `/radios/${roomId}`
          );
          if (res?.data) setCurrentRoom(res.data, res.serverTime);
          if (isAuthenticated && SocketClient.getSocket().connected) {
            SocketClient.getSocket().emit('radio:join', { roomId });
          }
        }
        setTunedIn(true);
      } catch (err: any) {
        setError(err?.message || 'No se pudo sintonizar la radio.');
      }
    },
    [isAuthenticated, emitAck, setCurrentRoom, setTunedIn, setError]
  );

  const leaveRoom = useCallback(() => {
    const roomId = useRadioStore.getState().currentRoom?.roomId;
    if (roomId && isAuthenticated) {
      SocketClient.getSocket().emit('radio:leave', { roomId });
    }
    resetRoom();
  }, [isAuthenticated, resetRoom]);

  const createRoom = useCallback(
    async (input: { title: string; description?: string; initialTrackUrl?: string; idempotencyKey?: string }) => {
      const { idempotencyKey, ...payload } = input;
      const res = await ApiClient.post<{ success: boolean; data: RadioRoomState; serverTime?: number }>(
        '/radios',
        payload,
        withIdempotencyKey(idempotencyKey || generateIdempotencyKey('radio-create'))
      );
      if (res?.data) {
        setCurrentRoom(res.data, res.serverTime);
        setTunedIn(true);
        const totalTracks = (res.data.currentTrack ? 1 : 0) + res.data.queue.length;
        if (totalTracks > 1) {
          useToastStore.getState().showToast(`Radio creada con ${totalTracks} canciones de la playlist.`);
        }
        if (SocketClient.getSocket().connected) {
          SocketClient.getSocket().emit('radio:join', { roomId: res.data.roomId }, (ackRes: SocketAckRes) => {
            if (ackRes?.ok && ackRes.room) setCurrentRoom(ackRes.room, ackRes.serverTime);
          });
        }
      }
      return res?.data;
    },
    [setCurrentRoom, setTunedIn]
  );

  const runHostAction = useCallback(
    async (
      socketEvent: string,
      restEndpoint: string,
      method: 'POST' | 'DELETE',
      body?: Record<string, unknown>
    ): Promise<{ addedCount?: number } | undefined> => {
      const roomId = useRadioStore.getState().currentRoom?.roomId;
      if (!roomId) return undefined;
      setError(null);
      if (SocketClient.isConnected()) {
        try {
          const res = await emitAck<SocketAckRes>(socketEvent, { roomId, ...(body || {}) });
          if (res.room) setCurrentRoom(res.room, res.serverTime);
          return { addedCount: res.addedCount };
        } catch {
          // Fallback automático a REST si el socket falló o perdió el room
        }
      }
      try {
        const res =
          method === 'POST'
            ? await ApiClient.post<{ success: boolean; data: RadioRoomState; addedCount?: number; serverTime?: number }>(
                restEndpoint,
                body || {},
                withIdempotencyKey(generateIdempotencyKey('radio-act'))
              )
            : await ApiClient.delete<{
                success: boolean;
                data: RadioRoomState;
                addedCount?: number;
                serverTime?: number;
              }>(restEndpoint);
        if (res?.data) setCurrentRoom(res.data, res.serverTime);
        return { addedCount: res?.addedCount };
      } catch (err: any) {
        if (err?.status === 404) {
          resetRoom();
          useToastStore.getState().showToast('La transmisión de radio ya finalizó.');
          return undefined;
        }
        setError(err?.message || 'Error ejecutando la acción en la radio.');
        throw err;
      }
    },
    [emitAck, setCurrentRoom, setError, resetRoom]
  );

  const endRoom = useCallback(async () => {
    const roomId = useRadioStore.getState().currentRoom?.roomId;
    if (!roomId) {
      resetRoom();
      return;
    }
    try {
      if (SocketClient.isConnected()) {
        try {
          await emitAck('radio:end', { roomId });
          return;
        } catch {
          // Fallback REST si falló el socket ack
        }
      }
      await ApiClient.delete(`/radios/${roomId}`).catch(() => {});
    } finally {
      resetRoom();
    }
  }, [emitAck, resetRoom]);

  const sendChat = useCallback(
    async (content: string) => {
      const roomId = useRadioStore.getState().currentRoom?.roomId;
      if (!roomId) return;
      await emitAck('radio:chat_message', { roomId, content });
    },
    [emitAck]
  );

  const sendReaction = useCallback(
    (emoji: RadioReactionEmoji) => {
      const roomId = useRadioStore.getState().currentRoom?.roomId;
      if (!roomId || !isAuthenticated) return;
      SocketClient.getSocket().emit('radio:reaction', { roomId, emoji });
    },
    [isAuthenticated]
  );

  const reportTrackEnded = useCallback(
    (trackId: string) => {
      const roomId = useRadioStore.getState().currentRoom?.roomId;
      if (!roomId || !isHost) return;
      void runHostAction('radio:track_ended', `/radios/${roomId}/control`, 'POST', {
        action: 'track_ended',
        trackId,
      }).catch(() => {});
    },
    [isHost, runHostAction]
  );

  const reportDuration = useCallback(
    (trackId: string, durationMs: number) => {
      const roomId = useRadioStore.getState().currentRoom?.roomId;
      if (!roomId || !isHost || durationMs <= 0) return;
      SocketClient.getSocket().emit('radio:report_duration', { roomId, trackId, durationMs });
    },
    [isHost]
  );

  return {
    activeRooms,
    currentRoom,
    isTunedIn,
    isHost,
    isLoading,
    isAuthenticated,
    refreshRooms,
    createRoom,
    tuneIn,
    leaveRoom,
    endRoom,
    addTrack: async (urlOrId: string, title?: string) => {
      const res = await runHostAction('radio:queue_add', `/radios/${currentRoomId}/queue`, 'POST', {
        urlOrId,
        provider: 'youtube',
        title,
      });
      const addedCount = res?.addedCount ?? 0;
      if (addedCount > 1) {
        useToastStore.getState().showToast(`Se agregaron ${addedCount} canciones de la playlist.`);
      }
    },
    removeTrack: async (itemId: string) => {
      await runHostAction('radio:queue_remove', `/radios/${currentRoomId}/queue/${itemId}`, 'DELETE', { itemId });
    },
    play: async () => {
      await runHostAction('radio:play', `/radios/${currentRoomId}/control`, 'POST', { action: 'play' });
    },
    pause: async () => {
      await runHostAction('radio:pause', `/radios/${currentRoomId}/control`, 'POST', { action: 'pause' });
    },
    skip: async () => {
      await runHostAction('radio:skip', `/radios/${currentRoomId}/control`, 'POST', { action: 'skip' });
    },
    previous: async () => {
      await runHostAction('radio:previous', `/radios/${currentRoomId}/control`, 'POST', { action: 'previous' });
    },
    toggleLoop: async () => {
      await runHostAction('radio:toggle_loop', `/radios/${currentRoomId}/control`, 'POST', { action: 'toggle_loop' });
    },
    seek: async (positionMs: number) => {
      await runHostAction('radio:seek', `/radios/${currentRoomId}/control`, 'POST', { action: 'seek', positionMs });
    },
    sendChat,
    sendReaction,
    reportTrackEnded,
    reportDuration,
  };
}

export function useRadioController(enabled: boolean) {
  useRadioSyncLifecycle(enabled);
  return useRadioActions();
}
