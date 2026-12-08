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

  it('starts enabled by default, lets user toggle each sound individually, and disables all when master is off', () => {
    render(<SoundsSettingsTab />);

    const master = screen.getByLabelText('Activar todos los sonidos') as HTMLInputElement;
    expect(master.checked).toBe(true);

    const msgToggle = screen.getByLabelText('Sonido al recibir mensajes de chat') as HTMLInputElement;
    const onlineToggle = screen.getByLabelText('Sonido de conexión de usuarios que sigues') as HTMLInputElement;
    const selectToggle = screen.getByLabelText('Sonido al seleccionar opciones') as HTMLInputElement;
    const hoverToggle = screen.getByLabelText('Sonido al pasar el mouse sobre opciones') as HTMLInputElement;
    const typingToggle = screen.getByLabelText('Sonido al escribir con el teclado') as HTMLInputElement;

    expect(msgToggle.checked).toBe(true);
    expect(onlineToggle.checked).toBe(true);
    expect(selectToggle.checked).toBe(true);
    expect(hoverToggle.checked).toBe(true);
    expect(typingToggle.checked).toBe(true);

    // Individual toggle
    fireEvent.click(hoverToggle);
    expect(useSoundStore.getState().uiHoverSound).toBe(false);
    expect(useSoundStore.getState().enabled).toBe(true);

    // Preview buttons work when enabled
    const playOnlineSpy = vi.spyOn(SoundEngine, 'playUserOnline').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: /Probar conexión/i }));
    expect(playOnlineSpy).toHaveBeenCalledTimes(1);

    // Master switch disables sub-controls and previews
    fireEvent.click(master);
    expect(useSoundStore.getState().enabled).toBe(false);
    expect(msgToggle).toBeDisabled();
    expect(onlineToggle).toBeDisabled();
    expect(typingToggle).toBeDisabled();
    expect(screen.getByRole('button', { name: /Probar mensaje/i })).toBeDisabled();
  });
});
