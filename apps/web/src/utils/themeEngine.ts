import { safeLocalGet, safeLocalSet } from './safeStorage.js';

export type ThemeMode = 'system' | 'dark' | 'light' | 'custom';
export type EffectiveColorScheme = 'dark' | 'light';

export type BrandShade = 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950;

export interface DeviceThemeConfig {
  mode: ThemeMode;
  accent: string;
  customBg?: string;
}

export interface BrandPalette {
  shades: Record<BrandShade, string>;
  hex500: string;
  contrastText: '#0a0a0a' | '#ffffff';
  textAdjusted: boolean;
}

export interface CustomSurfacePalette {
  bgHex: string;
  effectiveScheme: EffectiveColorScheme;
  bg: string;
  card: string;
  border: string;
  input: string;
  text: string;
  ink: string;
  muted: string;
  bgRgb: RgbTuple;
  cardRgb: RgbTuple;
  shadowPixel: string;
  scrollbarTrack: string;
  scrollbarThumb: string;
  statusBarStyle: 'black' | 'default';
}

export type RgbTuple = [number, number, number];

export const THEME_STORAGE_KEY = 'oomfy_device_theme_v1';
export const DEFAULT_THEME_MODE: ThemeMode = 'system';
export const DEFAULT_ACCENT_HEX = '#00dc65';
export const DEFAULT_CUSTOM_BG_HEX = '#181c24';

export function normalizeThemeMode(raw: unknown): ThemeMode {
  if (raw === 'system' || raw === 'dark' || raw === 'light' || raw === 'custom') return raw;
  return DEFAULT_THEME_MODE;
}

export function getSystemColorScheme(): EffectiveColorScheme {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

export function resolveEffectiveScheme(
  mode: ThemeMode,
  customBgHex?: string,
  systemScheme?: EffectiveColorScheme
): EffectiveColorScheme {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  if (mode === 'custom') return buildCustomSurfacePalette(customBgHex ?? DEFAULT_CUSTOM_BG_HEX).effectiveScheme;
  return systemScheme ?? getSystemColorScheme();
}

export const THEME_META_COLORS: Record<
  EffectiveColorScheme,
  { themeColor: string; statusBarStyle: 'black' | 'default' }
> = {
  dark: { themeColor: '#141414', statusBarStyle: 'default' },
  light: { themeColor: '#f5f5f3', statusBarStyle: 'default' },
};

const BRAND_SHADES: readonly BrandShade[] = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

const SURFACE_STYLE_VARS = [
  '--oomfy-bg',
  '--oomfy-card',
  '--oomfy-border',
  '--oomfy-input',
  '--oomfy-text',
  '--oomfy-ink',
  '--oomfy-muted',
  '--oomfy-shadow-pixel',
  '--scrollbar-track',
  '--scrollbar-thumb',
  '--oomfy-boot-bg',
] as const;

const DEFAULT_DARK_GREEN_SHADES: Record<BrandShade, string> = {
  50: '232 253 242',
  100: '197 249 222',
  200: '144 243 192',
  300: '80 233 157',
  400: '31 217 126',
  500: '0 220 101',
  600: '0 189 84',
  700: '0 148 68',
  800: '3 116 56',
  900: '4 95 48',
  950: '16 36 24',
};

/**
 * Normalizes a 3- or 6-digit hex color string (with or without leading `#`) to lowercase `#rrggbb`.
 * Returns `null` for invalid inputs.
 */
export function normalizeHexColor(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    const expanded = trimmed
      .split('')
      .map((ch) => ch + ch)
      .join('');
    return `#${expanded.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `#${trimmed.toLowerCase()}`;
  }
  return null;
}

/**
 * Parses and validates serialized device theme JSON, falling back to dark + default green.
 */
export function parseStoredTheme(raw: string | null): DeviceThemeConfig {
  const fallback: DeviceThemeConfig = {
    mode: DEFAULT_THEME_MODE,
    accent: DEFAULT_ACCENT_HEX,
  };
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>> | null;
    if (!parsed || typeof parsed !== 'object') return fallback;
    const mode: ThemeMode = normalizeThemeMode(parsed.mode);
    const accent =
      typeof parsed.accent === 'string'
        ? (normalizeHexColor(parsed.accent) ?? DEFAULT_ACCENT_HEX)
        : DEFAULT_ACCENT_HEX;
    const normalizedCustomBg =
      typeof parsed.customBg === 'string' ? normalizeHexColor(parsed.customBg) : null;

    if (mode === 'custom') {
      return { mode, accent, customBg: normalizedCustomBg ?? DEFAULT_CUSTOM_BG_HEX };
    }
    return normalizedCustomBg ? { mode, accent, customBg: normalizedCustomBg } : { mode, accent };
  } catch {
    return fallback;
  }
}

export function hexToRgb(hex: string): RgbTuple {
  const normalized = normalizeHexColor(hex) ?? DEFAULT_ACCENT_HEX;
  const clean = normalized.slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbToHex(rgb: RgbTuple): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

export function rgbToChannels(rgb: RgbTuple): string {
  return `${rgb[0]} ${rgb[1]} ${rgb[2]}`;
}

export function mixRgb(a: RgbTuple, b: RgbTuple, weightB: number): RgbTuple {
  const w = Math.max(0, Math.min(1, weightB));
  const inv = 1 - w;
  return [
    Math.round(a[0] * inv + b[0] * w),
    Math.round(a[1] * inv + b[1] * w),
    Math.round(a[2] * inv + b[2] * w),
  ];
}

export function rgbToHsl(rgb: RgbTuple): [number, number, number] {
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;

  if (d === 0) return [0, 0, l];

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;

  return [h * 60, s, l];
}

export function hslToRgb([h, s, l]: [number, number, number]): RgbTuple {
  const hue = ((h % 360) + 360) % 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  return [
    Math.max(0, Math.min(255, Math.round((r + m) * 255))),
    Math.max(0, Math.min(255, Math.round((g + m) * 255))),
    Math.max(0, Math.min(255, Math.round((b + m) * 255))),
  ];
}

function linearizeChannel(channel: number): number {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(rgb: RgbTuple): number {
  return (
    0.2126 * linearizeChannel(rgb[0]) +
    0.7152 * linearizeChannel(rgb[1]) +
    0.0722 * linearizeChannel(rgb[2])
  );
}

export function contrastRatio(a: RgbTuple, b: RgbTuple): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Picks dark or white foreground ink based on WCAG relative luminance threshold (0.17913).
 */
export function getReadableForeground(rgb: RgbTuple): '#0a0a0a' | '#ffffff' {
  return relativeLuminance(rgb) > 0.17913 ? '#0a0a0a' : '#ffffff';
}

/**
 * Adjusts HSL lightness toward dark (light mode) or light (dark mode) so the color
 * meets at least `targetRatio` contrast against `surfaceRgb`.
 */
export function ensureContrastOnSurface(
  rgb: RgbTuple,
  surfaceRgb: RgbTuple,
  targetRatio: number,
  mode: EffectiveColorScheme
): { rgb: RgbTuple; adjusted: boolean } {
  if (contrastRatio(rgb, surfaceRgb) >= targetRatio) {
    return { rgb, adjusted: false };
  }

  const [h, s, startL] = rgbToHsl(rgb);
  let low = mode === 'light' ? 0 : startL;
  let high = mode === 'light' ? startL : 1;
  let best = hslToRgb([h, s, mode === 'light' ? 0 : 1]);

  for (let i = 0; i < 16; i += 1) {
    const mid = (low + high) / 2;
    const candidate = hslToRgb([h, s, mid]);
    if (contrastRatio(candidate, surfaceRgb) >= targetRatio) {
      best = candidate;
      if (mode === 'light') low = mid;
      else high = mid;
    } else {
      if (mode === 'light') high = mid;
      else low = mid;
    }
  }

  if (contrastRatio(best, surfaceRgb) < targetRatio) {
    const pole: RgbTuple = mode === 'light' ? [0, 0, 0] : [255, 255, 255];
    best = mixRgb(best, pole, 0.5);
    if (contrastRatio(best, surfaceRgb) < targetRatio) {
      best = pole;
    }
  }

  return { rgb: best, adjusted: true };
}

function ensureContrastOnBoth(
  rgb: RgbTuple,
  bgRgb: RgbTuple,
  cardRgb: RgbTuple,
  targetRatio: number,
  scheme: EffectiveColorScheme
): { rgb: RgbTuple; adjusted: boolean } {
  const first = ensureContrastOnSurface(rgb, bgRgb, targetRatio, scheme);
  const second = ensureContrastOnSurface(first.rgb, cardRgb, targetRatio, scheme);
  if (contrastRatio(second.rgb, bgRgb) >= targetRatio) {
    return { rgb: second.rgb, adjusted: first.adjusted || second.adjusted };
  }
  const pole: RgbTuple = scheme === 'light' ? [0, 0, 0] : [255, 255, 255];
  return { rgb: pole, adjusted: true };
}

/**
 * Derives accessible surface, card, border, input, text, and muted tokens from any custom background hex.
 */
export function buildCustomSurfacePalette(rawBgHex: string): CustomSurfacePalette {
  const bgHex = normalizeHexColor(rawBgHex) ?? DEFAULT_CUSTOM_BG_HEX;
  const bgRgb = hexToRgb(bgHex);
  const white: RgbTuple = [255, 255, 255];
  const black: RgbTuple = [0, 0, 0];
  const lum = relativeLuminance(bgRgb);
  const effectiveScheme: EffectiveColorScheme = lum > 0.17913 ? 'light' : 'dark';

  let cardRgb: RgbTuple;
  if (effectiveScheme === 'dark') {
    // Near the dark/light luminance boundary, darken the card slightly so white text stays >= 4.5:1 on both
    cardRgb = lum > 0.10 ? mixRgb(bgRgb, black, 0.14) : mixRgb(bgRgb, white, lum < 0.02 ? 0.07 : 0.06);
  } else {
    cardRgb = lum > 0.88 ? mixRgb(bgRgb, black, 0.045) : mixRgb(bgRgb, white, 0.55);
  }

  const inputRgb =
    effectiveScheme === 'dark' ? mixRgb(bgRgb, black, 0.26) : mixRgb(bgRgb, black, 0.08);
  const borderRgb =
    effectiveScheme === 'dark'
      ? mixRgb(bgRgb, white, lum > 0.10 ? 0.22 : 0.17)
      : mixRgb(bgRgb, black, 0.2);

  const inkRgb: RgbTuple = effectiveScheme === 'dark' ? [255, 255, 255] : [13, 13, 13];
  const baseTextRgb: RgbTuple = effectiveScheme === 'dark' ? [234, 234, 234] : [31, 31, 31];
  const textRgb = ensureContrastOnBoth(baseTextRgb, bgRgb, cardRgb, 7.0, effectiveScheme).rgb;

  const baseMutedRgb = mixRgb(inkRgb, bgRgb, 0.36);
  const mutedRgb = ensureContrastOnBoth(baseMutedRgb, bgRgb, cardRgb, 4.5, effectiveScheme).rgb;
  const thumbRgb = ensureContrastOnSurface(mixRgb(inkRgb, bgRgb, 0.52), bgRgb, 2.2, effectiveScheme).rgb;

  return {
    bgHex,
    effectiveScheme,
    bg: rgbToChannels(bgRgb),
    card: rgbToChannels(cardRgb),
    border: rgbToChannels(borderRgb),
    input: rgbToChannels(inputRgb),
    text: rgbToChannels(textRgb),
    ink: rgbToChannels(inkRgb),
    muted: rgbToChannels(mutedRgb),
    bgRgb,
    cardRgb,
    shadowPixel:
      effectiveScheme === 'dark'
        ? '2px 2px 0px 0px rgba(0, 0, 0, 0.6)'
        : '2px 2px 0px 0px rgba(0, 0, 0, 0.16)',
    scrollbarTrack: bgHex,
    scrollbarThumb: rgbToHex(thumbRgb),
    statusBarStyle: 'default',
  };
}

/**
 * Generates the full 50..950 Tailwind brand scale and accessible contrast metadata.
 */
export function buildBrandPalette(
  accentHex: string,
  mode: ThemeMode,
  customBgHex?: string,
  systemScheme?: EffectiveColorScheme
): BrandPalette {
  const normalized = normalizeHexColor(accentHex) ?? DEFAULT_ACCENT_HEX;
  const customSurface = mode === 'custom' ? buildCustomSurfacePalette(customBgHex ?? DEFAULT_CUSTOM_BG_HEX) : null;
  const effectiveScheme: EffectiveColorScheme = resolveEffectiveScheme(mode, customBgHex, systemScheme);

  if (mode !== 'custom' && effectiveScheme === 'dark' && normalized === DEFAULT_ACCENT_HEX) {
    return {
      shades: { ...DEFAULT_DARK_GREEN_SHADES },
      hex500: DEFAULT_ACCENT_HEX,
      contrastText: '#0a0a0a',
      textAdjusted: false,
    };
  }

  const baseRgb = hexToRgb(normalized);
  const white: RgbTuple = [255, 255, 255];
  const black: RgbTuple = [0, 0, 0];

  const primarySurfaceRgb: RgbTuple = customSurface
    ? customSurface.bgRgb
    : (effectiveScheme === 'light' ? [245, 245, 243] : [27, 27, 27]);
  const secondarySurfaceRgb: RgbTuple = customSurface
    ? customSurface.cardRgb
    : (effectiveScheme === 'light' ? [255, 255, 255] : [20, 20, 20]);

  const shade600 =
    relativeLuminance(baseRgb) < 0.06 ? mixRgb(baseRgb, white, 0.16) : mixRgb(baseRgb, black, 0.14);

  const shade400Res = ensureContrastOnBoth(
    effectiveScheme === 'dark' ? mixRgb(baseRgb, white, 0.1) : baseRgb,
    primarySurfaceRgb,
    secondarySurfaceRgb,
    4.5,
    effectiveScheme
  );
  const shade300Res = ensureContrastOnBoth(
    effectiveScheme === 'dark' ? mixRgb(baseRgb, white, 0.28) : mixRgb(baseRgb, black, 0.18),
    primarySurfaceRgb,
    secondarySurfaceRgb,
    5.2,
    effectiveScheme
  );
  const shade100 =
    effectiveScheme === 'dark'
      ? mixRgb(baseRgb, white, 0.78)
      : ensureContrastOnBoth(
          mixRgb(baseRgb, black, 0.42),
          primarySurfaceRgb,
          secondarySurfaceRgb,
          6.0,
          'light'
        ).rgb;
  const shade950Base: RgbTuple = customSurface ? customSurface.bgRgb : [20, 20, 20];
  const shade950 =
    effectiveScheme === 'dark' ? mixRgb(baseRgb, shade950Base, 0.84) : mixRgb(baseRgb, white, 0.88);

  return {
    shades: {
      50: rgbToChannels(mixRgb(baseRgb, white, 0.9)),
      100: rgbToChannels(shade100),
      200: rgbToChannels(mixRgb(baseRgb, white, 0.55)),
      300: rgbToChannels(shade300Res.rgb),
      400: rgbToChannels(shade400Res.rgb),
      500: rgbToChannels(baseRgb),
      600: rgbToChannels(shade600),
      700: rgbToChannels(mixRgb(baseRgb, black, 0.32)),
      800: rgbToChannels(mixRgb(baseRgb, black, 0.48)),
      900: rgbToChannels(mixRgb(baseRgb, black, 0.62)),
      950: rgbToChannels(shade950),
    },
    hex500: normalized,
    contrastText: getReadableForeground(baseRgb),
    textAdjusted: shade400Res.adjusted,
  };
}

export function loadDeviceTheme(): DeviceThemeConfig {
  return parseStoredTheme(safeLocalGet(THEME_STORAGE_KEY));
}

export function saveDeviceTheme(config: DeviceThemeConfig): void {
  const safeMode: ThemeMode = normalizeThemeMode(config.mode);
  const safeAccent = normalizeHexColor(config.accent) ?? DEFAULT_ACCENT_HEX;
  const safeCustomBg = config.customBg ? normalizeHexColor(config.customBg) : null;
  const payload: DeviceThemeConfig =
    safeMode === 'custom'
      ? { mode: 'custom', accent: safeAccent, customBg: safeCustomBg ?? DEFAULT_CUSTOM_BG_HEX }
      : safeCustomBg
        ? { mode: safeMode, accent: safeAccent, customBg: safeCustomBg }
        : { mode: safeMode, accent: safeAccent };
  safeLocalSet(THEME_STORAGE_KEY, JSON.stringify(payload));
}

let onThemeAppliedCallback: (() => void) | null = null;

export function setThemeAppliedListener(listener: (() => void) | null): void {
  onThemeAppliedCallback = listener;
}

function setMetaContent(name: string, content: string): void {
  const meta = document.querySelector(`meta[name="${name}"]`);
  if (meta) meta.setAttribute('content', content);
}

/**
 * Applies theme mode, custom background surface tokens, brand palette CSS variables, and document meta tags onto the DOM.
 */
export function applyThemeToDocument(config: DeviceThemeConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const mode: ThemeMode = normalizeThemeMode(config.mode);
  const systemScheme = mode === 'system' ? getSystemColorScheme() : undefined;
  const palette = buildBrandPalette(config.accent, mode, config.customBg, systemScheme);

  if (mode === 'custom') {
    const surface = buildCustomSurfacePalette(config.customBg ?? DEFAULT_CUSTOM_BG_HEX);
    root.dataset.theme = surface.effectiveScheme;
    root.dataset.themeMode = 'custom';
    root.style.colorScheme = surface.effectiveScheme;
    root.classList.toggle('dark', surface.effectiveScheme === 'dark');
    root.classList.toggle('light', surface.effectiveScheme === 'light');

    root.style.setProperty('--oomfy-bg', surface.bg);
    root.style.setProperty('--oomfy-card', surface.card);
    root.style.setProperty('--oomfy-border', surface.border);
    root.style.setProperty('--oomfy-input', surface.input);
    root.style.setProperty('--oomfy-text', surface.text);
    root.style.setProperty('--oomfy-ink', surface.ink);
    root.style.setProperty('--oomfy-muted', surface.muted);
    root.style.setProperty('--oomfy-shadow-pixel', surface.shadowPixel);
    root.style.setProperty('--scrollbar-track', surface.scrollbarTrack);
    root.style.setProperty('--scrollbar-thumb', surface.scrollbarThumb);
    root.style.setProperty('--oomfy-boot-bg', surface.bgHex);

    setMetaContent('color-scheme', surface.effectiveScheme);
    setMetaContent('theme-color', surface.bgHex);
    setMetaContent('apple-mobile-web-app-status-bar-style', surface.statusBarStyle);
  } else {
    for (const cssVar of SURFACE_STYLE_VARS) {
      root.style.removeProperty(cssVar);
    }
    const effectiveScheme: EffectiveColorScheme = mode === 'system' ? (systemScheme ?? getSystemColorScheme()) : mode;
    root.dataset.theme = effectiveScheme;
    root.dataset.themeMode = mode;
    root.style.colorScheme = effectiveScheme;
    root.classList.toggle('dark', effectiveScheme === 'dark');
    root.classList.toggle('light', effectiveScheme === 'light');

    const meta = THEME_META_COLORS[effectiveScheme];
    setMetaContent('color-scheme', mode === 'system' ? 'light dark' : effectiveScheme);
    setMetaContent('theme-color', meta.themeColor);
    setMetaContent('apple-mobile-web-app-status-bar-style', meta.statusBarStyle);
  }

  for (const shade of BRAND_SHADES) {
    root.style.setProperty(`--oomfy-brand-${shade}`, palette.shades[shade]);
  }
  root.style.setProperty('--oomfy-brand-500-hex', palette.hex500);
  root.style.setProperty('--oomfy-brand-contrast', palette.contrastText);
  root.style.setProperty('--oomfy-boot-accent', palette.hex500);
  onThemeAppliedCallback?.();
}
