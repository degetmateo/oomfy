import { create } from 'zustand';
import { OnlineFollowedUser } from '@oomfy/shared';

export interface ConnectionToastItem {
  id: number;
  user: OnlineFollowedUser;
  createdAt: number;
}

interface PresenceState {
  onlineFollowing: OnlineFollowedUser[];
  isLoaded: boolean;
  connectionToasts: ConnectionToastItem[];
  setOnlineFollowing: (users: OnlineFollowedUser[]) => void;
  markUserOnline: (user: OnlineFollowedUser) => void;
  markUserOffline: (userId: string) => void;
  pushConnectionToast: (user: OnlineFollowedUser) => void;
  dismissConnectionToast: (id: number) => void;
  clear: () => void;
}

const MAX_CONNECTION_TOASTS = 3;
let nextToastId = 1;

function sortByConnectedOrder(users: OnlineFollowedUser[]): OnlineFollowedUser[] {
  const dedup = new Map<string, OnlineFollowedUser>();
  for (const u of users) {
    if (u?.id) dedup.set(u.id, u);
  }
  return Array.from(dedup.values()).sort((a, b) => {
    const ta = new Date(a.connected_at).getTime();
    const tb = new Date(b.connected_at).getTime();
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });
}

export const usePresenceStore = create<PresenceState>((set) => ({
  onlineFollowing: [],
  isLoaded: false,
  connectionToasts: [],

  setOnlineFollowing: (users) =>
    set({
      onlineFollowing: Array.isArray(users) ? sortByConnectedOrder(users) : [],
      isLoaded: true,
    }),

  markUserOnline: (user) =>
    set((state) => {
      if (!user?.id) return state;
      return {
        onlineFollowing: sortByConnectedOrder([user, ...state.onlineFollowing]),
      };
    }),

  markUserOffline: (userId) =>
    set((state) => {
      if (!userId) return state;
      const next = state.onlineFollowing.filter((u) => u.id !== userId);
      return next.length === state.onlineFollowing.length ? state : { onlineFollowing: next };
    }),

  pushConnectionToast: (user) =>
    set((state) => {
      if (!user?.id) return state;
      if (state.connectionToasts.some((t) => t.user.id === user.id)) return state;
      const item: ConnectionToastItem = { id: nextToastId++, user, createdAt: Date.now() };
      const next = [...state.connectionToasts, item].slice(-MAX_CONNECTION_TOASTS);
      return { connectionToasts: next };
    }),

  dismissConnectionToast: (id) =>
    set((state) => ({
      connectionToasts: state.connectionToasts.filter((t) => t.id !== id),
    })),

  clear: () => set({ onlineFollowing: [], isLoaded: false, connectionToasts: [] }),
}));
