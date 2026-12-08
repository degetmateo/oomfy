import { describe, it, expect, beforeEach } from 'vitest';
import { DEFAULT_SOUND_PREFERENCES, SOUND_STORAGE_KEY, useSoundStore } from './soundStore.js';
import { SoundEngine } from '../utils/soundEngine.js';

describe('soundStore & SoundEngine safety', () => {
  beforeEach(() => {
    localStorage.clear();
    SoundEngine.resetForTests();
    useSoundStore.setState({ ...DEFAULT_SOUND_PREFERENCES, initialized: false });
  });

  it('defaults to enabled with all individual toggles active and persists changes to localStorage', () => {
    useSoundStore.getState().initSounds();
    const s = useSoundStore.getState();
    expect(s.enabled).toBe(true);
    expect(s.chatMessageSound).toBe(true);
    expect(s.nudgeSound).toBe(true);
    expect(s.nudgeShake).toBe(true);
    expect(s.onlineAlertSound).toBe(true);
    expect(s.uiSelectSound).toBe(true);
    expect(s.uiHoverSound).toBe(true);
    expect(s.typingSound).toBe(true);
    expect(s.volume).toBe(0.7);

    useSoundStore.getState().setEnabled(false);
    useSoundStore.getState().setVolume(0.4);
    useSoundStore.getState().setTypingSound(false);
    useSoundStore.getState().setOnlineAlertSound(false);

    const saved = JSON.parse(localStorage.getItem(SOUND_STORAGE_KEY) || '{}');
    expect(saved.enabled).toBe(false);
    expect(saved.volume).toBe(0.4);
    expect(saved.typingSound).toBe(false);
    expect(saved.onlineAlertSound).toBe(false);
  });

  it('syncs from cross-tab storage events', () => {
    useSoundStore.getState().initSounds();
    localStorage.setItem(
      SOUND_STORAGE_KEY,
      JSON.stringify({ enabled: false, chatMessageSound: false, uiHoverSound: false, volume: 0.9 })
    );
    window.dispatchEvent(new StorageEvent('storage', { key: SOUND_STORAGE_KEY }));

    expect(useSoundStore.getState().enabled).toBe(false);
    expect(useSoundStore.getState().chatMessageSound).toBe(false);
    expect(useSoundStore.getState().uiHoverSound).toBe(false);
    expect(useSoundStore.getState().volume).toBe(0.9);
  });

  it('does not throw in SoundEngine when AudioContext is unavailable', () => {
    expect(() => SoundEngine.playChatMessage(0.7, true)).not.toThrow();
    expect(() => SoundEngine.playNudge(0.7, true)).not.toThrow();
    expect(() => SoundEngine.playUiSelect(0.7, true)).not.toThrow();
    expect(() => SoundEngine.playUiHover(0.7, true)).not.toThrow();
    expect(() => SoundEngine.playKeyTick(0.7, true)).not.toThrow();
    expect(() => SoundEngine.playUserOnline(0.7, true)).not.toThrow();
  });
});
