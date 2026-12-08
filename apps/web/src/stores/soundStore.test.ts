import { describe, it, expect, beforeEach } from 'vitest';
import { DEFAULT_SOUND_PREFERENCES, SOUND_STORAGE_KEY, useSoundStore } from './soundStore.js';
import { SoundEngine } from '../utils/soundEngine.js';

describe('soundStore & SoundEngine safety', () => {
  beforeEach(() => {
    localStorage.clear();
    SoundEngine.resetForTests();
    useSoundStore.setState({ ...DEFAULT_SOUND_PREFERENCES, initialized: false });
  });

  it('defaults to completely disabled (opt-in) and persists changes to localStorage', () => {
    useSoundStore.getState().initSounds();
    expect(useSoundStore.getState().enabled).toBe(false);
    expect(useSoundStore.getState().chatMessageSound).toBe(true);
    expect(useSoundStore.getState().nudgeSound).toBe(true);
    expect(useSoundStore.getState().nudgeShake).toBe(true);
    expect(useSoundStore.getState().volume).toBe(0.7);

    useSoundStore.getState().setEnabled(true);
    useSoundStore.getState().setVolume(0.4);
    useSoundStore.getState().setNudgeShake(false);

    const saved = JSON.parse(localStorage.getItem(SOUND_STORAGE_KEY) || '{}');
    expect(saved.enabled).toBe(true);
    expect(saved.volume).toBe(0.4);
    expect(saved.nudgeShake).toBe(false);
  });

  it('syncs from cross-tab storage events', () => {
    useSoundStore.getState().initSounds();
    localStorage.setItem(
      SOUND_STORAGE_KEY,
      JSON.stringify({ enabled: true, chatMessageSound: false, nudgeSound: true, nudgeShake: true, volume: 0.9 })
    );
    window.dispatchEvent(new StorageEvent('storage', { key: SOUND_STORAGE_KEY }));

    expect(useSoundStore.getState().enabled).toBe(true);
    expect(useSoundStore.getState().chatMessageSound).toBe(false);
    expect(useSoundStore.getState().volume).toBe(0.9);
  });

  it('does not throw in SoundEngine when AudioContext is unavailable', () => {
    expect(() => SoundEngine.playChatMessage(0.7, true)).not.toThrow();
    expect(() => SoundEngine.playNudge(0.7, true)).not.toThrow();
  });
});
