import { create } from 'zustand';
import { RadioChatMessagePayload, RadioReactionPayload, RadioRoomState, RadioRoomSummary } from '@oomfy/shared';

const MAX_CHAT_MESSAGES = 50;
const MAX_REACTIONS = 12;

interface RadioStoreState {
  activeRooms: RadioRoomSummary[];
  currentRoom: RadioRoomState | null;
  clockOffset: number;
  isTunedIn: boolean;
  isMuted: boolean;
  volume: number;
  chatMessages: RadioChatMessagePayload[];
  reactions: RadioReactionPayload[];
  isCreateModalOpen: boolean;
  isLoadingRooms: boolean;
  error: string | null;
  playerError: string | null;

  setActiveRooms: (rooms: RadioRoomSummary[], serverTime?: number) => void;
  setCurrentRoom: (room: RadioRoomState | null, serverTime?: number) => void;
  updateListenerCount: (roomId: string, listenerCount: number, serverTime?: number) => void;
  setTunedIn: (tuned: boolean) => void;
  setMuted: (muted: boolean) => void;
  setVolume: (volume: number) => void;
  appendChatMessage: (msg: RadioChatMessagePayload) => void;
  pushReaction: (reaction: RadioReactionPayload) => void;
  pruneReaction: (id: string) => void;
  setCreateModalOpen: (open: boolean) => void;
  setLoadingRooms: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setPlayerError: (error: string | null) => void;
  resetRoom: () => void;
  resetAll: () => void;
}

export const useRadioStore = create<RadioStoreState>((set) => ({
  activeRooms: [],
  currentRoom: null,
  clockOffset: 0,
  isTunedIn: false,
  isMuted: false,
  volume: 70,
  chatMessages: [],
  reactions: [],
  isCreateModalOpen: false,
  isLoadingRooms: false,
  error: null,
  playerError: null,

  setActiveRooms: (rooms, serverTime) =>
    set((s) => ({
      activeRooms: rooms,
      clockOffset: serverTime ? Math.round(serverTime - Date.now()) : s.clockOffset,
    })),

  setCurrentRoom: (room, serverTime) =>
    set((s) => ({
      currentRoom: room,
      clockOffset: serverTime ? Math.round(serverTime - Date.now()) : s.clockOffset,
      error: null,
    })),

  updateListenerCount: (roomId, listenerCount, serverTime) =>
    set((s) => ({
      clockOffset: serverTime ? Math.round(serverTime - Date.now()) : s.clockOffset,
      currentRoom: s.currentRoom?.roomId === roomId ? { ...s.currentRoom, listenerCount } : s.currentRoom,
      activeRooms: s.activeRooms.map((r) => (r.roomId === roomId ? { ...r, listenerCount } : r)),
    })),

  setTunedIn: (isTunedIn) => set({ isTunedIn }),
  setMuted: (isMuted) => set({ isMuted }),
  setVolume: (volume) => set({ volume: Math.max(0, Math.min(100, Math.round(volume))) }),

  appendChatMessage: (msg) =>
    set((s) => {
      if (s.chatMessages.some((m) => m.id === msg.id)) return s;
      return { chatMessages: [...s.chatMessages, msg].slice(-MAX_CHAT_MESSAGES) };
    }),

  pushReaction: (reaction) =>
    set((s) => ({
      reactions: [...s.reactions, reaction].slice(-MAX_REACTIONS),
    })),

  pruneReaction: (id) =>
    set((s) => ({
      reactions: s.reactions.filter((r) => r.id !== id),
    })),

  setCreateModalOpen: (isCreateModalOpen) => set({ isCreateModalOpen }),
  setLoadingRooms: (isLoadingRooms) => set({ isLoadingRooms }),
  setError: (error) => set({ error }),
  setPlayerError: (playerError) => set({ playerError }),

  resetRoom: () =>
    set({
      currentRoom: null,
      isTunedIn: false,
      chatMessages: [],
      reactions: [],
      error: null,
      playerError: null,
    }),

  resetAll: () =>
    set({
      activeRooms: [],
      currentRoom: null,
      clockOffset: 0,
      isTunedIn: false,
      chatMessages: [],
      reactions: [],
      isCreateModalOpen: false,
      isLoadingRooms: false,
      error: null,
      playerError: null,
    }),
}));
