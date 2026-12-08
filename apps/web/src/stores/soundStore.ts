import { create } from 'zustand';
import { safeLocalGet, safeLocalSet } from '../utils/safeStorage.js';
import { SoundEngine } from '../utils/soundEngine.js';
import { attachUiSoundFeedback } from '../utils/uiSoundFeedback.js';

export const SOUND_STORAGE_KEY = 'oomfy_sounds_v1';

export interface SoundPreferences {
  enabled: boolean;
  chatMessageSound: boolean;
  nudgeSound: boolean;
  nudgeShake: boolean;
  onlineAlertSound: boolean;
  uiSelectSound: boolean;
  uiHoverSound: boolean;
  typingSound: boolean;
  volume: number;
}

export const DEFAULT_SOUND_PREFERENCES: SoundPreferences = {
  enabled: true,
  chatMessageSound: true,
  nudgeSound: true,
  nudgeShake: true,
  onlineAlertSound: true,
  uiSelectSound: true,
  uiHoverSound: true,
  typingSound: true,
  volume: 0.7,
};

interface SoundState extends SoundPreferences {
  initialized: boolean;
  initSounds: () => void;
  setEnabled: (enabled: boolean) => void;
  setChatMessageSound: (enabled: boolean) => void;
  setNudgeSound: (enabled: boolean) => void;
  setNudgeShake: (enabled: boolean) => void;
  setOnlineAlertSound: (enabled: boolean) => void;
  setUiSelectSound: (enabled: boolean) => void;
  setUiHoverSound: (enabled: boolean) => void;
  setTypingSound: (enabled: boolean) => void;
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
      enabled: parsed.enabled !== false,
      chatMessageSound: parsed.chatMessageSound !== false,
      nudgeSound: parsed.nudgeSound !== false,
      nudgeShake: parsed.nudgeShake !== false,
      onlineAlertSound: parsed.onlineAlertSound !== false,
      uiSelectSound: parsed.uiSelectSound !== false,
      uiHoverSound: parsed.uiHoverSound !== false,
      typingSound: parsed.typingSound !== false,
      volume: clampVolume(parsed.volume),
    };
  } catch {
    return { ...DEFAULT_SOUND_PREFERENCES };
  }
}

function extractPrefs(state: SoundPreferences): SoundPreferences {
  return {
    enabled: state.enabled,
    chatMessageSound: state.chatMessageSound,
    nudgeSound: state.nudgeSound,
    nudgeShake: state.nudgeShake,
    onlineAlertSound: state.onlineAlertSound,
    uiSelectSound: state.uiSelectSound,
    uiHoverSound: state.uiHoverSound,
    typingSound: state.typingSound,
    volume: state.volume,
  };
}

function persistPreferences(state: SoundPreferences): void {
  safeLocalSet(SOUND_STORAGE_KEY, JSON.stringify(extractPrefs(state)));
}

let storageListenerAttached = false;

export const useSoundStore = create<SoundState>((set, get) => {
  const updateFlag = <K extends keyof SoundPreferences>(key: K, value: SoundPreferences[K]) => {
    const next = { ...extractPrefs(get()), [key]: value };
    persistPreferences(next);
    set({ [key]: value } as Pick<SoundState, K>);
  };

  return {
    ...DEFAULT_SOUND_PREFERENCES,
    initialized: false,

    initSounds: () => {
      const prefs = loadPreferences();
      set({ ...prefs, initialized: true });
      SoundEngine.attachGestureUnlock();
      attachUiSoundFeedback();

      if (typeof window !== 'undefined' && !storageListenerAttached) {
        storageListenerAttached = true;
        window.addEventListener('storage', (event: StorageEvent) => {
          if (event.key === SOUND_STORAGE_KEY || event.key === null) {
            get().syncFromStorage();
          }
        });
      }
    },

    setEnabled: (enabled) => updateFlag('enabled', Boolean(enabled)),
    setChatMessageSound: (enabled) => updateFlag('chatMessageSound', Boolean(enabled)),
    setNudgeSound: (enabled) => updateFlag('nudgeSound', Boolean(enabled)),
    setNudgeShake: (enabled) => updateFlag('nudgeShake', Boolean(enabled)),
    setOnlineAlertSound: (enabled) => updateFlag('onlineAlertSound', Boolean(enabled)),
    setUiSelectSound: (enabled) => updateFlag('uiSelectSound', Boolean(enabled)),
    setUiHoverSound: (enabled) => updateFlag('uiHoverSound', Boolean(enabled)),
    setTypingSound: (enabled) => updateFlag('typingSound', Boolean(enabled)),
    setVolume: (volume) => updateFlag('volume', clampVolume(volume)),

    syncFromStorage: () => {
      set({ ...loadPreferences(), initialized: true });
    },
  };
});
