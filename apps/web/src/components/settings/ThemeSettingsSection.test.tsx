import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SettingsView } from '../../views/SettingsView.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useEmoteStore } from '../../stores/emoteStore.js';
import { useThemeStore } from '../../stores/themeStore.js';
import { ApiClient } from '../../services/api.js';
import { DEFAULT_ACCENT_HEX, THEME_STORAGE_KEY } from '../../utils/themeEngine.js';

describe('ThemeSettingsSection in Configuración -> Personalización', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.head.innerHTML = `
      <meta name="color-scheme" content="dark" />
      <meta name="theme-color" content="#141414" />
      <meta name="apple-mobile-web-app-status-bar-style" content="black" />
    `;
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.className = '';
    document.documentElement.removeAttribute('style');

    useThemeStore.setState({ mode: 'dark', accent: DEFAULT_ACCENT_HEX, initialized: false });
    useThemeStore.getState().initTheme();

    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 'u1', username: 'tester', name: 'Tester', role: 'member' } as any,
    });
    useEmoteStore.setState({
      emotes: [],
      emoteMap: {},
      userEmoteMap: {},
      isLoaded: true,
      isLoading: false,
    });
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [] } as any);
  });

  const renderPersonalizationTab = () =>
    render(
      <MemoryRouter initialEntries={['/settings?tab=customization']}>
        <SettingsView />
      </MemoryRouter>
    );

  it('switches between Tema oscuro and Tema claro and persists per device', () => {
    renderPersonalizationTab();

    const darkRadio = screen.getByRole('radio', { name: /Tema oscuro/i });
    const lightRadio = screen.getByRole('radio', { name: /Tema claro/i });
    expect(darkRadio).toBeChecked();

    fireEvent.click(lightRadio);
    expect(lightRadio).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe('light');
    expect(JSON.parse(localStorage.getItem(THEME_STORAGE_KEY)!)).toEqual({
      mode: 'light',
      accent: DEFAULT_ACCENT_HEX,
    });

    fireEvent.click(darkRadio);
    expect(darkRadio).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(JSON.parse(localStorage.getItem(THEME_STORAGE_KEY)!)).toEqual({
      mode: 'dark',
      accent: DEFAULT_ACCENT_HEX,
    });
  });

  it('updates custom highlight color from color picker, hex input, and resets with Verde por defecto', () => {
    renderPersonalizationTab();

    const picker = screen.getByLabelText(/Selector de color de resaltado/i) as HTMLInputElement;
    const hexInput = screen.getByLabelText(/Código hexadecimal del color de resaltado/i) as HTMLInputElement;
    const resetBtn = screen.getByRole('button', { name: /Verde por defecto/i });

    expect(resetBtn).toBeDisabled();

    fireEvent.change(picker, { target: { value: '#ff3366' } });
    expect(hexInput.value).toBe('#ff3366');
    expect(document.documentElement.style.getPropertyValue('--oomfy-brand-500-hex')).toBe('#ff3366');
    expect(document.documentElement.style.getPropertyValue('--oomfy-brand-500')).toBe('255 51 102');
    expect(resetBtn).not.toBeDisabled();

    fireEvent.change(hexInput, { target: { value: '#09f' } });
    fireEvent.blur(hexInput);
    expect(hexInput.value).toBe('#0099ff');
    expect(document.documentElement.style.getPropertyValue('--oomfy-brand-500-hex')).toBe('#0099ff');
    expect(JSON.parse(localStorage.getItem(THEME_STORAGE_KEY)!)).toEqual({
      mode: 'dark',
      accent: '#0099ff',
    });

    fireEvent.click(resetBtn);
    expect(hexInput.value).toBe(DEFAULT_ACCENT_HEX);
    expect(picker.value).toBe(DEFAULT_ACCENT_HEX);
    expect(document.documentElement.style.getPropertyValue('--oomfy-brand-500-hex')).toBe(DEFAULT_ACCENT_HEX);
    expect(resetBtn).toBeDisabled();
  });

  it('shows accessible error on invalid hex code without overwriting the active color', () => {
    renderPersonalizationTab();

    const hexInput = screen.getByLabelText(/Código hexadecimal del color de resaltado/i) as HTMLInputElement;
    fireEvent.change(hexInput, { target: { value: '#zzzzzz' } });
    fireEvent.keyDown(hexInput, { key: 'Enter' });

    expect(screen.getByRole('alert')).toHaveTextContent(/código hex válido/i);
    expect(hexInput).toHaveAttribute('aria-invalid', 'true');
    expect(document.documentElement.style.getPropertyValue('--oomfy-brand-500-hex')).toBe(DEFAULT_ACCENT_HEX);
  });

  it('syncs theme updates across tabs via window storage events', () => {
    renderPersonalizationTab();

    localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ mode: 'light', accent: '#7c3aed' }));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY }));
    });

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--oomfy-brand-500-hex')).toBe('#7c3aed');
    expect((screen.getByLabelText(/Código hexadecimal/i) as HTMLInputElement).value).toBe('#7c3aed');
  });

  it('survives restricted storage environments where localStorage throws SecurityError', () => {
    const origStorage = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
    try {
      expect(() => useThemeStore.getState().initTheme()).not.toThrow();
      renderPersonalizationTab();
      fireEvent.click(screen.getByRole('radio', { name: /Tema claro/i }));
      expect(document.documentElement.dataset.theme).toBe('light');
    } finally {
      if (origStorage) Object.defineProperty(window, 'localStorage', origStorage);
    }
  });
});
