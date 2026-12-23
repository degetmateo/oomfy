import { create } from 'zustand';

type Resolver = (token: string | null) => void;

interface StepUpState {
  isOpen: boolean;
  error: string | null;
  resetKey: number;
  requestStepUp: () => Promise<string | null>;
  resolve: (token: string) => void;
  fail: (message?: string) => void;
  cancel: () => void;
}

let pendingPromise: Promise<string | null> | null = null;
let pendingResolver: Resolver | null = null;

export const useStepUpStore = create<StepUpState>((set) => ({
  isOpen: false,
  error: null,
  resetKey: 0,

  requestStepUp: () => {
    if (pendingPromise) return pendingPromise;
    pendingPromise = new Promise<string | null>((resolve) => {
      pendingResolver = resolve;
    });
    set((s) => ({ isOpen: true, error: null, resetKey: s.resetKey + 1 }));
    return pendingPromise;
  },

  resolve: (token: string) => {
    const r = pendingResolver;
    pendingResolver = null;
    pendingPromise = null;
    set({ isOpen: false, error: null });
    r?.(token);
  },

  fail: (message = 'No se pudo completar la verificación. Inténtalo nuevamente.') => {
    set((s) => ({ error: message, resetKey: s.resetKey + 1 }));
  },

  cancel: () => {
    const r = pendingResolver;
    pendingResolver = null;
    pendingPromise = null;
    set({ isOpen: false, error: null });
    r?.(null);
  },
}));
