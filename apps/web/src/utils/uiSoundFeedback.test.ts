import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DEFAULT_SOUND_PREFERENCES, useSoundStore } from '../stores/soundStore.js';
import { SoundEngine } from './soundEngine.js';
import { attachUiSoundFeedback, detachUiSoundFeedbackForTests } from './uiSoundFeedback.js';

describe('uiSoundFeedback global passive delegation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    detachUiSoundFeedbackForTests();
    SoundEngine.resetForTests();
    useSoundStore.setState({ ...DEFAULT_SOUND_PREFERENCES, initialized: true });
    document.body.innerHTML = '';
    attachUiSoundFeedback();
  });

  afterEach(() => {
    detachUiSoundFeedbackForTests();
    document.body.innerHTML = '';
  });

  it('plays select sound on interactive button pointerdown and respects uiSelectSound toggle & data-no-ui-sound', () => {
    const selectSpy = vi.spyOn(SoundEngine, 'playUiSelect').mockReturnValue(true);

    const btn = document.createElement('button');
    btn.innerHTML = '<span>Guardar</span>';
    document.body.appendChild(btn);

    btn.querySelector('span')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(selectSpy).toHaveBeenCalledTimes(1);

    // data-no-ui-sound skips sound
    const silentBtn = document.createElement('button');
    silentBtn.setAttribute('data-no-ui-sound', 'true');
    document.body.appendChild(silentBtn);
    silentBtn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(selectSpy).toHaveBeenCalledTimes(1);

    // Disable uiSelectSound
    useSoundStore.getState().setUiSelectSound(false);
    btn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(selectSpy).toHaveBeenCalledTimes(1);
  });

  it('plays hover sound only for mouse pointerType and deduplicates across child elements', () => {
    const hoverSpy = vi.spyOn(SoundEngine, 'playUiHover').mockReturnValue(true);

    const link = document.createElement('a');
    link.href = '/explore';
    const child = document.createElement('span');
    link.appendChild(child);
    document.body.appendChild(link);

    const makePointerOver = (pointerType: string) =>
      Object.assign(new Event('pointerover', { bubbles: true }), { pointerType });

    // Touch hover ignored
    link.dispatchEvent(makePointerOver('touch'));
    expect(hoverSpy).not.toHaveBeenCalled();

    // Mouse hover plays once across parent & child
    link.dispatchEvent(makePointerOver('mouse'));
    child.dispatchEvent(makePointerOver('mouse'));
    expect(hoverSpy).toHaveBeenCalledTimes(1);
  });

  it('plays typing sound on text inputs while ignoring modifiers and master-off', () => {
    const keySpy = vi.spyOn(SoundEngine, 'playKeyTick').mockReturnValue(true);

    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);

    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(keySpy).toHaveBeenCalledTimes(1);

    // Modifier shortcut ignored
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }));
    expect(keySpy).toHaveBeenCalledTimes(1);

    // Master switch off silences typing sound
    useSoundStore.getState().setEnabled(false);
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
    expect(keySpy).toHaveBeenCalledTimes(1);
  });
});
