import { create } from 'zustand';

export type ToastVariant = 'success' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
  actionHref?: string;
  actionLabel?: string;
}

export interface ToastOptions {
  actionHref?: string;
  actionLabel?: string;
}

interface ToastState {
  toast: ToastItem | null;
  showToast: (message: string, variant?: ToastVariant, options?: ToastOptions) => void;
  dismissToast: () => void;
}

let nextId = 1;

export const useToastStore = create<ToastState>((set) => ({
  toast: null,
  showToast: (message, variant = 'success', options) =>
    set({ toast: { id: nextId++, message, variant, actionHref: options?.actionHref, actionLabel: options?.actionLabel } }),
  dismissToast: () => set({ toast: null }),
}));
