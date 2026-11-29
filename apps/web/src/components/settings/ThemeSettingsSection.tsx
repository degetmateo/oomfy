import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Moon, Palette, RotateCcw, Sun } from 'lucide-react';
import { useThemeStore } from '../../stores/themeStore.js';
import {
  DEFAULT_ACCENT_HEX,
  ThemeMode,
  buildBrandPalette,
  normalizeHexColor,
} from '../../utils/themeEngine.js';

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemeMode;
  label: string;
  description: string;
  bgHex: string;
  cardHex: string;
  borderHex: string;
}> = [
  {
    value: 'dark',
    label: 'Tema oscuro',
    description: 'Fondo oscuro clásico',
    bgHex: '#141414',
    cardHex: '#1b1b1b',
    borderHex: '#2a2a2a',
  },
  {
    value: 'light',
    label: 'Tema claro',
    description: 'Fondo claro luminoso',
    bgHex: '#f5f5f3',
    cardHex: '#ffffff',
    borderHex: '#d4d4d0',
  },
];

export const ThemeSettingsSection: React.FC = () => {
  const { mode, accent, setMode, setAccent, resetAccent } = useThemeStore();
  const [hexInput, setHexInput] = useState(accent);
  const [hexError, setHexError] = useState<string | null>(null);

  useEffect(() => {
    setHexInput(accent);
    setHexError(null);
  }, [accent]);

  const palette = useMemo(() => buildBrandPalette(accent, mode), [accent, mode]);
  const isDefaultAccent = accent.toLowerCase() === DEFAULT_ACCENT_HEX;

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
          Fondo de la interfaz
        </legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {THEME_OPTIONS.map((opt) => {
            const active = mode === opt.value;
            const Icon = opt.value === 'dark' ? Moon : Sun;
            return (
              <label
                key={opt.value}
                className={`relative flex items-center gap-3 p-3 border cursor-pointer transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-brand-500 ${
                  active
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
                  style={{ backgroundColor: opt.bgHex, borderColor: opt.borderHex }}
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
                      <span>{opt.label}</span>
                    </span>
                    {active && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase text-brand-400">
                        <Check className="w-3 h-3" aria-hidden="true" />
                        <span>Activo</span>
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
            className={`flex items-center bg-dark-card border px-2.5 h-10 w-36 ${
              hexError ? 'border-red-500' : 'border-dark-border focus-within:border-brand-500'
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
