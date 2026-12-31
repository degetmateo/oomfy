import { create } from 'zustand';
import {
  DEFAULT_ACCENT_HEX,
  DEFAULT_CUSTOM_BG_HEX,
  DEFAULT_THEME_MODE,
  EffectiveColorScheme,
  THEME_STORAGE_KEY,
  ThemeMode,
  applyThemeToDocument,
  getSystemColorScheme,
  loadDeviceTheme,
  normalizeHexColor,
  normalizeThemeMode,
  resolveEffectiveScheme,
  saveDeviceTheme,
} from '../utils/themeEngine.js';

interface ThemeState {
  mode: ThemeMode;
  accent: string;
  customBg: string;
  hasCustomBg: boolean;
  systemScheme: EffectiveColorScheme;
  resolvedScheme: EffectiveColorScheme;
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
let activeMediaQuery: MediaQueryList | null = null;
let activeMediaListener: (() => void) | null = null;

function detachMediaListener(): void {
  if (!activeMediaQuery || !activeMediaListener) return;
  if (typeof activeMediaQuery.removeEventListener === 'function') {
    activeMediaQuery.removeEventListener('change', activeMediaListener);
  } else if (typeof activeMediaQuery.removeListener === 'function') {
    activeMediaQuery.removeListener(activeMediaListener);
  }
  activeMediaQuery = null;
  activeMediaListener = null;
}

function attachMediaListener(onChange: () => void): void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    detachMediaListener();
    return;
  }
  const mq = window.matchMedia('(prefers-color-scheme: light)');
  if (mq === activeMediaQuery) return;
  detachMediaListener();
  activeMediaQuery = mq;
  activeMediaListener = onChange;
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', onChange);
  } else if (typeof mq.addListener === 'function') {
    mq.addListener(onChange);
  }
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: DEFAULT_THEME_MODE,
  accent: DEFAULT_ACCENT_HEX,
  customBg: DEFAULT_CUSTOM_BG_HEX,
  hasCustomBg: false,
  systemScheme: getSystemColorScheme(),
  resolvedScheme: resolveEffectiveScheme(DEFAULT_THEME_MODE, DEFAULT_CUSTOM_BG_HEX),
  initialized: false,

  initTheme: () => {
    const systemScheme = getSystemColorScheme();
    const config = loadDeviceTheme();
    applyThemeToDocument(config);
    set({
      mode: config.mode,
      accent: config.accent,
      customBg: config.customBg ?? DEFAULT_CUSTOM_BG_HEX,
      hasCustomBg: Boolean(config.customBg),
      systemScheme,
      resolvedScheme: resolveEffectiveScheme(config.mode, config.customBg, systemScheme),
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

    attachMediaListener(() => {
      const nextSys = getSystemColorScheme();
      const { mode, accent, customBg, hasCustomBg } = get();
      if (mode === 'system') {
        applyThemeToDocument(hasCustomBg ? { mode, accent, customBg } : { mode, accent });
      }
      set({
        systemScheme: nextSys,
        resolvedScheme: resolveEffectiveScheme(mode, customBg, nextSys),
      });
    });
  },

  setMode: (mode) => {
    const safeMode: ThemeMode = normalizeThemeMode(mode);
    const { accent, customBg, hasCustomBg } = get();
    const systemScheme = getSystemColorScheme();
    const next =
      safeMode === 'custom'
        ? { mode: 'custom' as const, accent, customBg }
        : hasCustomBg
          ? { mode: safeMode, accent, customBg }
          : { mode: safeMode, accent };
    saveDeviceTheme(next);
    applyThemeToDocument(next);
    set({
      mode: safeMode,
      systemScheme,
      resolvedScheme: resolveEffectiveScheme(safeMode, customBg, systemScheme),
      ...(safeMode === 'custom' ? { hasCustomBg: true } : {}),
    });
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
    set({
      mode: 'custom',
      customBg: normalized,
      hasCustomBg: true,
      resolvedScheme: resolveEffectiveScheme('custom', normalized),
    });
    return true;
  },

  resetCustomBg: () => {
    get().setCustomBg(DEFAULT_CUSTOM_BG_HEX);
  },

  syncFromStorage: () => {
    const systemScheme = getSystemColorScheme();
    const config = loadDeviceTheme();
    applyThemeToDocument(config);
    set({
      mode: config.mode,
      accent: config.accent,
      customBg: config.customBg ?? DEFAULT_CUSTOM_BG_HEX,
      hasCustomBg: Boolean(config.customBg),
      systemScheme,
      resolvedScheme: resolveEffectiveScheme(config.mode, config.customBg, systemScheme),
      initialized: true,
    });
  },
}));
