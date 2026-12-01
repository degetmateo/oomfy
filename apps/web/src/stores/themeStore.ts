import { create } from 'zustand';
import {
  DEFAULT_ACCENT_HEX,
  DEFAULT_CUSTOM_BG_HEX,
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
  customBg: string;
  hasCustomBg: boolean;
  initialized: boolean;
  initTheme: () => void;
  setMode: (mode: ThemeMode) => void;
  setAccent: (rawHex: string) => boolean;
  resetAccent: () => void;
  setCustomBg: (rawHex: string) => boolean;
  resetCustomBg: () => void;
  syncFromStorage: () => void;
}

let storageListenerAttached = false;

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: DEFAULT_THEME_MODE,
  accent: DEFAULT_ACCENT_HEX,
  customBg: DEFAULT_CUSTOM_BG_HEX,
  hasCustomBg: false,
  initialized: false,

  initTheme: () => {
    const config = loadDeviceTheme();
    applyThemeToDocument(config);
    set({
      mode: config.mode,
      accent: config.accent,
      customBg: config.customBg ?? DEFAULT_CUSTOM_BG_HEX,
      hasCustomBg: Boolean(config.customBg),
      initialized: true,
    });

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
    const safeMode: ThemeMode = mode === 'light' ? 'light' : mode === 'custom' ? 'custom' : 'dark';
    const { accent, customBg, hasCustomBg } = get();
    const next =
      safeMode === 'custom'
        ? { mode: 'custom' as const, accent, customBg }
        : hasCustomBg
          ? { mode: safeMode, accent, customBg }
          : { mode: safeMode, accent };
    saveDeviceTheme(next);
    applyThemeToDocument(next);
    set({ mode: safeMode, ...(safeMode === 'custom' ? { hasCustomBg: true } : {}) });
  },

  setAccent: (rawHex) => {
    const normalized = normalizeHexColor(rawHex);
    if (!normalized) return false;
    const { mode, customBg, hasCustomBg } = get();
    const next =
      mode === 'custom' || hasCustomBg
        ? { mode, accent: normalized, customBg }
        : { mode, accent: normalized };
    saveDeviceTheme(next);
    applyThemeToDocument(next);
    set({ accent: normalized });
    return true;
  },

  resetAccent: () => {
    get().setAccent(DEFAULT_ACCENT_HEX);
  },

  setCustomBg: (rawHex) => {
    const normalized = normalizeHexColor(rawHex);
    if (!normalized) return false;
    const next = { mode: 'custom' as const, accent: get().accent, customBg: normalized };
    saveDeviceTheme(next);
    applyThemeToDocument(next);
    set({ mode: 'custom', customBg: normalized, hasCustomBg: true });
    return true;
  },

  resetCustomBg: () => {
    get().setCustomBg(DEFAULT_CUSTOM_BG_HEX);
  },

  syncFromStorage: () => {
    const config = loadDeviceTheme();
    applyThemeToDocument(config);
    set({
      mode: config.mode,
      accent: config.accent,
      customBg: config.customBg ?? DEFAULT_CUSTOM_BG_HEX,
      hasCustomBg: Boolean(config.customBg),
      initialized: true,
    });
  },
}));
