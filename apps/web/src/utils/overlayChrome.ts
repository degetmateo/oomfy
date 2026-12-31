import {
  EffectiveColorScheme,
  THEME_META_COLORS,
  hexToRgb,
  mixRgb,
  normalizeHexColor,
  rgbToHex,
  setThemeAppliedListener,
} from './themeEngine.js';

export type DarkOverlayMode = 'opaque' | 'scrim';

export interface DarkOverlayChromeOptions {
  mode?: DarkOverlayMode;
  opacity?: number;
  color?: string;
}

interface OverlayEntry {
  id: number;
  mode: DarkOverlayMode;
  opacity: number;
  color?: string;
}

let nextOverlayId = 1;
let activeOverlays: OverlayEntry[] = [];

function setMetaContent(name: string, content: string): void {
  const meta = document.querySelector(`meta[name="${name}"]`);
  if (meta) meta.setAttribute('content', content);
}

function readCurrentThemeMeta(): {
  scheme: EffectiveColorScheme;
  metaColorScheme: 'light dark' | EffectiveColorScheme;
  themeColor: string;
  statusBarStyle: 'black' | 'default';
} {
  const root = document.documentElement;
  const scheme: EffectiveColorScheme = root.dataset.theme === 'light' ? 'light' : 'dark';
  const metaColorScheme = root.dataset.themeMode === 'system' ? 'light dark' : scheme;
  const preset = THEME_META_COLORS[scheme];
  if (root.dataset.themeMode === 'custom') {
    const customHex = normalizeHexColor(root.style.getPropertyValue('--oomfy-boot-bg'));
    if (customHex) return { scheme, metaColorScheme, themeColor: customHex, statusBarStyle: preset.statusBarStyle };
  }
  return { scheme, metaColorScheme, themeColor: preset.themeColor, statusBarStyle: preset.statusBarStyle };
}

function computeOverlayChromeColor(baseHex: string, entry: OverlayEntry): string {
  if (entry.color) {
    const normalized = normalizeHexColor(entry.color);
    if (normalized) return normalized;
  }
  const weight = Math.max(0, Math.min(1, entry.opacity));
  return rgbToHex(mixRgb(hexToRgb(baseHex), [0, 0, 0], weight));
}

function pickWinningOverlay(): OverlayEntry | null {
  if (activeOverlays.length === 0) return null;
  for (let i = activeOverlays.length - 1; i >= 0; i -= 1) {
    if (activeOverlays[i].mode === 'opaque') return activeOverlays[i];
  }
  return activeOverlays.reduce((best, item) => (item.opacity >= best.opacity ? item : best));
}

function syncOverlayChrome(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const winner = pickWinningOverlay();

  if (!winner) {
    delete root.dataset.darkOverlay;
    delete root.dataset.darkOverlayDismissing;
    root.style.removeProperty('--oomfy-overlay-chrome-bg');
    const restored = readCurrentThemeMeta();
    root.style.colorScheme = restored.scheme;
    setMetaContent('color-scheme', restored.metaColorScheme);
    setMetaContent('theme-color', restored.themeColor);
    setMetaContent('apple-mobile-web-app-status-bar-style', restored.statusBarStyle);
    return;
  }

  const base = readCurrentThemeMeta();
  const chromeHex = computeOverlayChromeColor(base.themeColor, winner);
  root.dataset.darkOverlay = winner.mode;
  root.style.setProperty('--oomfy-overlay-chrome-bg', chromeHex);
  setMetaContent('color-scheme', 'dark');
  setMetaContent('theme-color', chromeHex);
  setMetaContent('apple-mobile-web-app-status-bar-style', 'black-translucent');
}

export function reapplyActiveOverlayChrome(): void {
  if (activeOverlays.length > 0) syncOverlayChrome();
}

setThemeAppliedListener(reapplyActiveOverlayChrome);

export function acquireDarkOverlayChrome(options: DarkOverlayChromeOptions = {}): () => void {
  const entry: OverlayEntry = {
    id: nextOverlayId++,
    mode: options.mode ?? 'scrim',
    opacity: options.opacity ?? (options.mode === 'opaque' ? 1 : 0.8),
    color: options.color,
  };
  activeOverlays.push(entry);
  syncOverlayChrome();

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeOverlays = activeOverlays.filter((item) => item.id !== entry.id);
    syncOverlayChrome();
  };
}

export function setDarkOverlayDismissing(dismissing: boolean): void {
  if (typeof document === 'undefined') return;
  if (dismissing) document.documentElement.dataset.darkOverlayDismissing = 'true';
  else delete document.documentElement.dataset.darkOverlayDismissing;
}

export function __resetOverlayChromeForTests(): void {
  activeOverlays = [];
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    delete root.dataset.darkOverlay;
    delete root.dataset.darkOverlayDismissing;
    root.style.removeProperty('--oomfy-overlay-chrome-bg');
  }
}
