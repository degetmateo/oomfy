import { create } from 'zustand';

export interface InAppNotificationToastItem {
  id: number;
  dedupeKey: string;
  kind: 'notification' | 'chat';
  title: string;
  body?: string;
  avatarUrl?: string | null;
  username: string;
  href: string;
  createdAt: number;
}

export type InAppNotificationToastInput = Omit<InAppNotificationToastItem, 'id' | 'createdAt'>;

const MAX_TOASTS = 3;
let nextToastId = 1;

interface InAppNotificationState {
  toasts: InAppNotificationToastItem[];
  pushToast: (input: InAppNotificationToastInput) => void;
  dismissToast: (id: number) => void;
  clear: () => void;
}

export const useInAppNotificationStore = create<InAppNotificationState>((set) => ({
  toasts: [],
  pushToast: (input) =>
    set((state) => {
      const item: InAppNotificationToastItem = {
        ...input,
        id: nextToastId++,
        createdAt: Date.now(),
      };
      const filtered = state.toasts.filter((t) => t.dedupeKey !== input.dedupeKey);
      return { toasts: [...filtered, item].slice(-MAX_TOASTS) };
    }),
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
  clear: () => set({ toasts: [] }),
}));
