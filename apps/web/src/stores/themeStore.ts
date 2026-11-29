import { create } from 'zustand';
import {
  DEFAULT_ACCENT_HEX,
  DEFAULT_THEME_MODE,
  THEME_STORAGE_KEY,
  ThemeMode,
  applyThemeToDocument,
  loadDeviceTheme,
  normalizeHexColor,
  saveDeviceTheme,
} from '../utils/themeEngine.js';

interface ThemeState {
  mode: ThemeMode;
  accent: string;
  initialized: boolean;
  initTheme: () => void;
  setMode: (mode: ThemeMode) => void;
  setAccent: (rawHex: string) => boolean;
  resetAccent: () => void;
  syncFromStorage: () => void;
}

let storageListenerAttached = false;

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: DEFAULT_THEME_MODE,
  accent: DEFAULT_ACCENT_HEX,
  initialized: false,

  initTheme: () => {
    const config = loadDeviceTheme();
    applyThemeToDocument(config);
    set({ mode: config.mode, accent: config.accent, initialized: true });

    if (typeof window !== 'undefined' && !storageListenerAttached) {
      storageListenerAttached = true;
      window.addEventListener('storage', (event: StorageEvent) => {
        if (event.key === THEME_STORAGE_KEY || event.key === null) {
          get().syncFromStorage();
        }
      });
    }
  },

  setMode: (mode) => {
    const safeMode: ThemeMode = mode === 'light' ? 'light' : 'dark';
    const next = { mode: safeMode, accent: get().accent };
    saveDeviceTheme(next);
    applyThemeToDocument(next);
    set({ mode: safeMode });
  },

  setAccent: (rawHex) => {
    const normalized = normalizeHexColor(rawHex);
    if (!normalized) return false;
    const next = { mode: get().mode, accent: normalized };
    saveDeviceTheme(next);
    applyThemeToDocument(next);
    set({ accent: normalized });
    return true;
  },

  resetAccent: () => {
    get().setAccent(DEFAULT_ACCENT_HEX);
  },

  syncFromStorage: () => {
    const config = loadDeviceTheme();
    applyThemeToDocument(config);
    set({ mode: config.mode, accent: config.accent, initialized: true });
  },
}));
