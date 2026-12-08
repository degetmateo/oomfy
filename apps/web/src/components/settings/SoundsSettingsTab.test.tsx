import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SoundsSettingsTab } from './SoundsSettingsTab.js';
import { DEFAULT_SOUND_PREFERENCES, useSoundStore } from '../../stores/soundStore.js';
import { SoundEngine } from '../../utils/soundEngine.js';

describe('SoundsSettingsTab', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    SoundEngine.resetForTests();
    useSoundStore.setState({ ...DEFAULT_SOUND_PREFERENCES, initialized: true });
  });

  it('starts disabled with sub-controls disabled until master switch is enabled', () => {
    render(<SoundsSettingsTab />);

    expect(screen.getByText('BETA')).toBeInTheDocument();
    const master = screen.getByLabelText('Activar sonidos en oomfy') as HTMLInputElement;
    expect(master.checked).toBe(false);

    const msgToggle = screen.getByLabelText('Sonido al recibir mensajes de chat') as HTMLInputElement;
    const testMsgBtn = screen.getByRole('button', { name: /Probar mensaje/i });
    const testNudgeBtn = screen.getByRole('button', { name: /Probar zumbido/i });
    expect(msgToggle).toBeDisabled();
    expect(testMsgBtn).toBeDisabled();
    expect(testNudgeBtn).toBeDisabled();

    const playMsgSpy = vi.spyOn(SoundEngine, 'playChatMessage').mockReturnValue(true);
    fireEvent.click(master);

    expect(useSoundStore.getState().enabled).toBe(true);
    expect(msgToggle).not.toBeDisabled();
    expect(testMsgBtn).not.toBeDisabled();
    expect(playMsgSpy).toHaveBeenCalledTimes(1);

    const playNudgeSpy = vi.spyOn(SoundEngine, 'playNudge').mockReturnValue(true);
    fireEvent.click(testNudgeBtn);
    expect(playNudgeSpy).toHaveBeenCalledTimes(1);
  });
});
