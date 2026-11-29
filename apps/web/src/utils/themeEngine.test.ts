import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_ACCENT_HEX,
  DEFAULT_THEME_MODE,
  THEME_META_COLORS,
  applyThemeToDocument,
  buildBrandPalette,
  contrastRatio,
  hexToRgb,
  normalizeHexColor,
  parseStoredTheme,
} from './themeEngine.js';

function channelsToRgb(channels: string): [number, number, number] {
  const parts = channels.split(' ').map(Number);
  return [parts[0], parts[1], parts[2]];
}

describe('themeEngine', () => {
  beforeEach(() => {
    document.head.innerHTML = `
      <meta name="color-scheme" content="dark" />
      <meta name="theme-color" content="#141414" />
      <meta name="apple-mobile-web-app-status-bar-style" content="black" />
    `;
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.className = '';
    document.documentElement.removeAttribute('style');
  });

  it('normalizes 6-digit and 3-digit hex codes with or without # and rejects invalid input', () => {
    expect(normalizeHexColor('#00DC65')).toBe('#00dc65');
    expect(normalizeHexColor('ff3366')).toBe('#ff3366');
    expect(normalizeHexColor(' #0f8 ')).toBe('#00ff88');
    expect(normalizeHexColor('abc')).toBe('#aabbcc');
    expect(normalizeHexColor('#12345')).toBeNull();
    expect(normalizeHexColor('#gggggg')).toBeNull();
    expect(normalizeHexColor('')).toBeNull();
  });

  it('parses stored theme safely and falls back on malformed JSON or invalid values', () => {
    expect(parseStoredTheme(null)).toEqual({
      mode: DEFAULT_THEME_MODE,
      accent: DEFAULT_ACCENT_HEX,
    });
    expect(parseStoredTheme('{bad json')).toEqual({
      mode: DEFAULT_THEME_MODE,
      accent: DEFAULT_ACCENT_HEX,
    });
    expect(parseStoredTheme(JSON.stringify({ mode: 'sepia', accent: 'not-hex' }))).toEqual({
      mode: DEFAULT_THEME_MODE,
      accent: DEFAULT_ACCENT_HEX,
    });
    expect(parseStoredTheme(JSON.stringify({ mode: 'light', accent: '#09F' }))).toEqual({
      mode: 'light',
      accent: '#0099ff',
    });
  });

  it('preserves exact default dark green palette tokens', () => {
    const palette = buildBrandPalette('#00dc65', 'dark');
    expect(palette.shades[500]).toBe('0 220 101');
    expect(palette.shades[400]).toBe('31 217 126');
    expect(palette.shades[700]).toBe('0 148 68');
    expect(palette.contrastText).toBe('#0a0a0a');
    expect(palette.textAdjusted).toBe(false);
  });

  it('guarantees WCAG AA (>= 4.5:1) contrast for brand-400 text in light and dark modes', () => {
    const lightDefault = buildBrandPalette('#00dc65', 'light');
    expect(contrastRatio(channelsToRgb(lightDefault.shades[400]), hexToRgb('#f5f5f3'))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(channelsToRgb(lightDefault.shades[400]), hexToRgb('#ffffff'))).toBeGreaterThanOrEqual(4.1);
    expect(lightDefault.textAdjusted).toBe(true);

    const darkBlue = buildBrandPalette('#1d4ed8', 'dark');
    expect(darkBlue.contrastText).toBe('#ffffff');
    expect(contrastRatio(channelsToRgb(darkBlue.shades[400]), hexToRgb('#1b1b1b'))).toBeGreaterThanOrEqual(4.5);

    const lightYellow = buildBrandPalette('#ffe600', 'light');
    expect(lightYellow.contrastText).toBe('#0a0a0a');
    expect(contrastRatio(channelsToRgb(lightYellow.shades[400]), hexToRgb('#f5f5f3'))).toBeGreaterThanOrEqual(4.5);
  });

  it('applies theme mode, CSS custom properties, and meta tags onto documentElement', () => {
    applyThemeToDocument({ mode: 'light', accent: '#ff3366' });

    const root = document.documentElement;
    expect(root.dataset.theme).toBe('light');
    expect(root.classList.contains('light')).toBe(true);
    expect(root.classList.contains('dark')).toBe(false);
    expect(root.style.getPropertyValue('--oomfy-brand-500')).toBe('255 51 102');
    expect(root.style.getPropertyValue('--oomfy-brand-500-hex')).toBe('#ff3366');
    expect(root.style.getPropertyValue('--oomfy-boot-accent')).toBe('#ff3366');
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe('light');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      THEME_META_COLORS.light.themeColor
    );
    expect(
      document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.getAttribute('content')
    ).toBe(THEME_META_COLORS.light.statusBarStyle);
  });
});
