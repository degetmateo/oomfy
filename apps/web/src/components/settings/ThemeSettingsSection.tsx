import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Monitor, Moon, Paintbrush, Palette, RotateCcw, Sun } from 'lucide-react';
import { useThemeStore } from '../../stores/themeStore.js';
import {
  DEFAULT_ACCENT_HEX,
  DEFAULT_CUSTOM_BG_HEX,
  ThemeMode,
  buildBrandPalette,
  buildCustomSurfacePalette,
  normalizeHexColor,
  rgbToHex,
} from '../../utils/themeEngine.js';

const PRESET_THEME_OPTIONS: ReadonlyArray<{
  value: 'dark' | 'light';
  label: string;
  description: string;
  bgHex: string;
  cardHex: string;
  borderHex: string;
}> = [
    {
      value: 'dark',
      label: 'Oscuro',
      description: 'Tema oscuro',
      bgHex: '#141414',
      cardHex: '#1b1b1b',
      borderHex: '#2a2a2a',
    },
    {
      value: 'light',
      label: 'Claro',
      description: 'Tema claro',
      bgHex: '#f5f5f3',
      cardHex: '#ffffff',
      borderHex: '#d4d4d0',
    },
  ];

function channelsToHex(channels: string): string {
  const parts = channels.split(' ').map(Number);
  return rgbToHex([parts[0] || 0, parts[1] || 0, parts[2] || 0]);
}

export const ThemeSettingsSection: React.FC = () => {
  const mode = useThemeStore((s) => s.mode);
  const accent = useThemeStore((s) => s.accent);
  const customBg = useThemeStore((s) => s.customBg);
  const systemScheme = useThemeStore((s) => s.systemScheme);
  const setMode = useThemeStore((s) => s.setMode);
  const setAccent = useThemeStore((s) => s.setAccent);
  const resetAccent = useThemeStore((s) => s.resetAccent);
  const setCustomBg = useThemeStore((s) => s.setCustomBg);
  const resetCustomBg = useThemeStore((s) => s.resetCustomBg);

  const [hexInput, setHexInput] = useState(accent);
  const [hexError, setHexError] = useState<string | null>(null);
  const [bgHexInput, setBgHexInput] = useState(customBg);
  const [bgHexError, setBgHexError] = useState<string | null>(null);

  useEffect(() => {
    setHexInput(accent);
    setHexError(null);
  }, [accent]);

  useEffect(() => {
    setBgHexInput(customBg);
    setBgHexError(null);
  }, [customBg]);

  const palette = useMemo(
    () => buildBrandPalette(accent, mode, customBg, systemScheme),
    [accent, mode, customBg, systemScheme]
  );
  const customSurface = useMemo(() => buildCustomSurfacePalette(customBg), [customBg]);
  const isDefaultAccent = accent.toLowerCase() === DEFAULT_ACCENT_HEX;
  const isDefaultCustomBg = customBg.toLowerCase() === DEFAULT_CUSTOM_BG_HEX;

  const handleColorPickerChange = (value: string) => {
    setAccent(value);
    setHexInput(value.toLowerCase());
    setHexError(null);
  };

  const handleHexInputChange = (raw: string) => {
    setHexInput(raw);
    const trimmed = raw.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
      setAccent(raw);
      setHexError(null);
    } else if (hexError) {
      setHexError(null);
    }
  };

  const commitHexInput = () => {
    const normalized = normalizeHexColor(hexInput);
    if (normalized) {
      setAccent(normalized);
      setHexInput(normalized);
      setHexError(null);
      return;
    }
    setHexError('Ingresa un código hex válido (ej. #00dc65).');
  };

  const handleResetAccent = () => {
    resetAccent();
    setHexInput(DEFAULT_ACCENT_HEX);
    setHexError(null);
  };

  const handleBgPickerChange = (value: string) => {
    setCustomBg(value);
    setBgHexInput(value.toLowerCase());
    setBgHexError(null);
  };

  const handleBgHexInputChange = (raw: string) => {
    setBgHexInput(raw);
    const trimmed = raw.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
      setCustomBg(raw);
      setBgHexError(null);
    } else if (bgHexError) {
      setBgHexError(null);
    }
  };

  const commitBgHexInput = () => {
    const normalized = normalizeHexColor(bgHexInput);
    if (normalized) {
      setCustomBg(normalized);
      setBgHexInput(normalized);
      setBgHexError(null);
      return;
    }
    setBgHexError(`Ingresa un código hex válido (ej. ${DEFAULT_CUSTOM_BG_HEX}).`);
  };

  const handleResetCustomBg = () => {
    resetCustomBg();
    setBgHexInput(DEFAULT_CUSTOM_BG_HEX);
    setBgHexError(null);
  };

  const allThemeOptions: Array<{
    value: ThemeMode;
    label: string;
    description: string;
    bgHex: string;
    bgStyle?: string;
    cardHex: string;
    borderHex: string;
    Icon: typeof Moon;
  }> = [
      {
        value: 'system',
        label: 'Sistema',
        description: `Tema de tu dispositivo`,
        bgHex: systemScheme === 'light' ? '#f5f5f3' : '#141414',
        bgStyle: 'linear-gradient(135deg, #141414 50%, #f5f5f3 50%)',
        cardHex: systemScheme === 'light' ? '#ffffff' : '#1b1b1b',
        borderHex: systemScheme === 'light' ? '#d4d4d0' : '#2a2a2a',
        Icon: Monitor,
      },
      ...PRESET_THEME_OPTIONS.map((opt) => ({
        ...opt,
        Icon: opt.value === 'dark' ? Moon : Sun,
      })),
      {
        value: 'custom',
        label: 'Custom',
        description: 'Tema personalizado',
        bgHex: customSurface.bgHex,
        cardHex: channelsToHex(customSurface.card),
        borderHex: channelsToHex(customSurface.border),
        Icon: Paintbrush,
      },
    ];

  return (
    <section aria-labelledby="theme-settings-heading" className="flex flex-col gap-4 font-mono">
      <div>
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4 text-brand-400 flex-shrink-0" aria-hidden="true" />
          <h3 id="theme-settings-heading" className="text-sm font-bold text-white">
            Tema y colores
          </h3>
        </div>
        <p className="text-xs text-dark-muted font-sans leading-relaxed mt-1">
          Se guarda en este dispositivo. Puedes usar un tema distinto en cada uno de tus dispositivos.
        </p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-xs font-bold uppercase tracking-wider text-white mb-1.5">
          Tema de la interfaz
        </legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {allThemeOptions.map((opt) => {
            const active = mode === opt.value;
            const { Icon } = opt;
            return (
              <label
                key={opt.value}
                className={`relative flex items-center gap-3 p-3 border cursor-pointer transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-brand-500 ${active
                  ? 'border-brand-500 bg-brand-950/30'
                  : 'border-dark-border bg-dark-card hover:border-brand-500/50'
                  }`}
              >
                <input
                  type="radio"
                  name="oomfy-theme-mode"
                  value={opt.value}
                  checked={active}
                  onChange={() => setMode(opt.value)}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className="oomfy-color-swatch w-10 h-10 flex-shrink-0 border flex flex-col justify-between p-1"
                  style={{
                    ...(opt.bgStyle ? { backgroundImage: opt.bgStyle } : { backgroundColor: opt.bgHex }),
                    borderColor: opt.borderHex,
                  }}
                >
                  <span
                    className="block w-full h-3 border"
                    style={{ backgroundColor: opt.cardHex, borderColor: opt.borderHex }}
                  />
                  <span className="block w-5 h-1.5" style={{ backgroundColor: accent }} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Icon className="w-3.5 h-3.5 text-brand-400 flex-shrink-0" aria-hidden="true" />
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {active && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase text-brand-400 flex-shrink-0">
                        <Check className="w-3 h-3" aria-hidden="true" />

                      </span>
                    )}
                  </span>
                  <span className="block text-[11px] text-dark-muted font-sans mt-0.5">
                    {opt.description}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {mode === 'custom' && (
        <div className="flex flex-col gap-2.5 p-3 border border-dark-border bg-dark-card/50">
          <div>
            <label
              htmlFor="theme-bg-hex"
              className="text-xs font-bold uppercase tracking-wider text-white"
            >
              Color de fondo personalizado
            </label>
            <p className="text-xs text-dark-muted font-sans leading-relaxed mt-0.5">
              El texto, tarjetas y bordes se ajustan automáticamente para mantener buena legibilidad.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              id="theme-bg-picker"
              type="color"
              aria-label="Selector de color de fondo"
              value={customBg}
              onChange={(e) => handleBgPickerChange(e.target.value)}
              className="oomfy-color-swatch w-11 h-10 p-0.5 bg-dark-card border border-dark-border hover:border-brand-500 cursor-pointer flex-shrink-0"
            />

            <div
              className={`flex items-center bg-dark-card border px-2.5 h-10 w-36 ${bgHexError ? 'border-red-500' : 'border-dark-border focus-within:border-brand-500'
                }`}
            >
              <input
                id="theme-bg-hex"
                type="text"
                inputMode="text"
                spellCheck={false}
                autoComplete="off"
                maxLength={7}
                value={bgHexInput}
                aria-label="Código hexadecimal del color de fondo"
                aria-invalid={Boolean(bgHexError)}
                aria-describedby={bgHexError ? 'theme-bg-error' : undefined}
                placeholder={DEFAULT_CUSTOM_BG_HEX}
                onChange={(e) => handleBgHexInputChange(e.target.value)}
                onBlur={commitBgHexInput}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitBgHexInput();
                  }
                }}
                className="w-full bg-transparent text-xs text-white font-mono outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleResetCustomBg}
              disabled={isDefaultCustomBg && bgHexInput.trim().toLowerCase() === DEFAULT_CUSTOM_BG_HEX && !bgHexError}
              className="h-10 px-3 bg-dark-card border border-dark-border hover:border-brand-500 disabled:opacity-50 text-xs font-bold text-white flex items-center gap-1.5 pixel-button transition-colors"
            >
              <span
                className="oomfy-color-swatch inline-block w-3 h-3 border border-white/20 flex-shrink-0"
                style={{ backgroundColor: DEFAULT_CUSTOM_BG_HEX }}
                aria-hidden="true"
              />
              <RotateCcw className="w-3.5 h-3.5 text-brand-400 flex-shrink-0" aria-hidden="true" />
              <span>Fondo por defecto</span>
            </button>
          </div>

          {bgHexError && (
            <p id="theme-bg-error" role="alert" className="text-xs text-red-400 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
              <span>{bgHexError}</span>
            </p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2.5">
        <div>
          <label
            htmlFor="theme-accent-hex"
            className="text-xs font-bold uppercase tracking-wider text-white"
          >
            Color de resaltado
          </label>
          <p className="text-xs text-dark-muted font-sans leading-relaxed mt-0.5">
            Elige el color para botones, iconos activos y enlaces.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            id="theme-accent-picker"
            type="color"
            aria-label="Selector de color de resaltado"
            value={accent}
            onChange={(e) => handleColorPickerChange(e.target.value)}
            className="oomfy-color-swatch w-11 h-10 p-0.5 bg-dark-card border border-dark-border hover:border-brand-500 cursor-pointer flex-shrink-0"
          />

          <div
            className={`flex items-center bg-dark-card border px-2.5 h-10 w-36 ${hexError ? 'border-red-500' : 'border-dark-border focus-within:border-brand-500'
              }`}
          >
            <input
              id="theme-accent-hex"
              type="text"
              inputMode="text"
              spellCheck={false}
              autoComplete="off"
              maxLength={7}
              value={hexInput}
              aria-label="Código hexadecimal del color de resaltado"
              aria-invalid={Boolean(hexError)}
              aria-describedby={hexError ? 'theme-accent-error' : undefined}
              placeholder={DEFAULT_ACCENT_HEX}
              onChange={(e) => handleHexInputChange(e.target.value)}
              onBlur={commitHexInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitHexInput();
                }
              }}
              className="w-full bg-transparent text-xs text-white font-mono outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleResetAccent}
            disabled={isDefaultAccent && hexInput.trim().toLowerCase() === DEFAULT_ACCENT_HEX && !hexError}
            className="h-10 px-3 bg-dark-card border border-dark-border hover:border-brand-500 disabled:opacity-50 text-xs font-bold text-white flex items-center gap-1.5 pixel-button transition-colors"
          >
            <span
              className="oomfy-color-swatch inline-block w-3 h-3 border border-black/30 flex-shrink-0"
              style={{ backgroundColor: DEFAULT_ACCENT_HEX }}
              aria-hidden="true"
            />
            <RotateCcw className="w-3.5 h-3.5 text-brand-400 flex-shrink-0" aria-hidden="true" />
            <span>Verde por defecto</span>
          </button>
        </div>

        {hexError && (
          <p id="theme-accent-error" role="alert" className="text-xs text-red-400 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
            <span>{hexError}</span>
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2.5 p-2.5 bg-dark-card border border-dark-border text-xs">
          <span className="text-[11px] text-dark-muted">Vista previa:</span>
          <span className="px-2.5 py-1 bg-brand-500 text-black font-bold uppercase text-[11px]">
            Botón
          </span>
          <span className="text-brand-400 font-bold">@oomfy</span>
          <span className="px-2 py-0.5 border border-brand-500 bg-brand-950/40 text-brand-400 text-[11px]">
            #pixel
          </span>
          <span className="text-dark-text font-sans text-[11px]">Texto legible</span>
        </div>

        {palette.textAdjusted && !isDefaultAccent && (
          <p className="text-[11px] text-dark-muted font-sans">
            El tono en textos e iconos se ajustó automáticamente para mantener buena legibilidad.
          </p>
        )}
      </div>
    </section>
  );
};
