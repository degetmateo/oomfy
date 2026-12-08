import { create } from 'zustand';
import { safeLocalGet, safeLocalSet } from '../utils/safeStorage.js';
import { SoundEngine } from '../utils/soundEngine.js';

export const SOUND_STORAGE_KEY = 'oomfy_sounds_v1';

export interface SoundPreferences {
  enabled: boolean;
  chatMessageSound: boolean;
  nudgeSound: boolean;
  nudgeShake: boolean;
  volume: number;
}

export const DEFAULT_SOUND_PREFERENCES: SoundPreferences = {
  enabled: false,
  chatMessageSound: true,
  nudgeSound: true,
  nudgeShake: true,
  volume: 0.7,
};

interface SoundState extends SoundPreferences {
  initialized: boolean;
  initSounds: () => void;
  setEnabled: (enabled: boolean) => void;
  setChatMessageSound: (enabled: boolean) => void;
  setNudgeSound: (enabled: boolean) => void;
  setNudgeShake: (enabled: boolean) => void;
  setVolume: (volume: number) => void;
  syncFromStorage: () => void;
}

function clampVolume(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_SOUND_PREFERENCES.volume;
  return Math.round(Math.min(1, Math.max(0.1, num)) * 10) / 10;
}

function loadPreferences(): SoundPreferences {
  const raw = safeLocalGet(SOUND_STORAGE_KEY);
  if (!raw) return { ...DEFAULT_SOUND_PREFERENCES };
  try {
    const parsed = JSON.parse(raw) as Partial<SoundPreferences>;
    return {
      enabled: parsed.enabled === true,
      chatMessageSound: parsed.chatMessageSound !== false,
      nudgeSound: parsed.nudgeSound !== false,
      nudgeShake: parsed.nudgeShake !== false,
      volume: clampVolume(parsed.volume),
    };
  } catch {
    return { ...DEFAULT_SOUND_PREFERENCES };
  }
}

function persistPreferences(state: SoundPreferences): void {
  safeLocalSet(
    SOUND_STORAGE_KEY,
    JSON.stringify({
      enabled: state.enabled,
      chatMessageSound: state.chatMessageSound,
      nudgeSound: state.nudgeSound,
      nudgeShake: state.nudgeShake,
      volume: state.volume,
    })
  );
}

let storageListenerAttached = false;

export const useSoundStore = create<SoundState>((set, get) => ({
  ...DEFAULT_SOUND_PREFERENCES,
  initialized: false,

  initSounds: () => {
    const prefs = loadPreferences();
    set({ ...prefs, initialized: true });
    SoundEngine.attachGestureUnlock();

    if (typeof window !== 'undefined' && !storageListenerAttached) {
      storageListenerAttached = true;
      window.addEventListener('storage', (event: StorageEvent) => {
        if (event.key === SOUND_STORAGE_KEY || event.key === null) {
          get().syncFromStorage();
        }
      });
    }
  },

  setEnabled: (enabled) => {
    const next = { ...get(), enabled: Boolean(enabled) };
    persistPreferences(next);
    set({ enabled: next.enabled });
  },

  setChatMessageSound: (chatMessageSound) => {
    const next = { ...get(), chatMessageSound: Boolean(chatMessageSound) };
    persistPreferences(next);
    set({ chatMessageSound: next.chatMessageSound });
  },

  setNudgeSound: (nudgeSound) => {
    const next = { ...get(), nudgeSound: Boolean(nudgeSound) };
    persistPreferences(next);
    set({ nudgeSound: next.nudgeSound });
  },

  setNudgeShake: (nudgeShake) => {
    const next = { ...get(), nudgeShake: Boolean(nudgeShake) };
    persistPreferences(next);
    set({ nudgeShake: next.nudgeShake });
  },

  setVolume: (volume) => {
    const clamped = clampVolume(volume);
    const next = { ...get(), volume: clamped };
    persistPreferences(next);
    set({ volume: clamped });
  },

  syncFromStorage: () => {
    set({ ...loadPreferences(), initialized: true });
  },
}));
