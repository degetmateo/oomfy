import React, { useId } from 'react';
import { Clock } from 'lucide-react';

interface Props {
  hours: number;
  minutes: number;
  durationMinutes: number;
  onChangeHours: (val: string) => void;
  onChangeMinutes: (val: string) => void;
  onSelectPreset: (minutes: number) => void;
  onBlurValidate: () => void;
}

const DURATION_PRESETS = [
  { label: '10 min', minutes: 10 },
  { label: '30 min', minutes: 30 },
  { label: '1 h', minutes: 60 },
  { label: '6 h', minutes: 360 },
  { label: '12 h', minutes: 720 },
  { label: '24 h', minutes: 1440 },
] as const;

export const PollDurationSelector: React.FC<Props> = ({
  hours, minutes, durationMinutes, onChangeHours, onChangeMinutes, onSelectPreset, onBlurValidate,
}) => {
  const hoursId = useId();
  const minutesId = useId();
  const helpId = useId();

  return (
    <div className="pt-2 border-t border-dark-border/60 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-dark-muted uppercase">
          <Clock className="w-3.5 h-3.5 text-brand-400" aria-hidden="true" />
          Duración
        </span>
        <span id={helpId} className="text-[11px] text-dark-muted font-sans">
          Mín. 10 min • Máx. 24 h (1 día)
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Duración rápida de encuesta">
        {DURATION_PRESETS.map((preset) => {
          const active = durationMinutes === preset.minutes;
          return (
            <button
              key={preset.minutes}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectPreset(preset.minutes)}
              className={`px-2 py-1 text-[11px] border transition-colors ${
                active
                  ? 'border-brand-500 bg-brand-500/20 text-brand-400 font-bold'
                  : 'border-dark-border bg-dark-bg text-dark-muted hover:text-white'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={hoursId} className="text-[11px] text-dark-muted">Horas (0–24)</label>
          <input
            id={hoursId}
            type="text"
            inputMode="numeric"
            value={String(hours)}
            aria-describedby={helpId}
            onChange={(e) => onChangeHours(e.target.value)}
            onBlur={onBlurValidate}
            className="w-full px-2.5 py-1.5 min-h-[40px] bg-dark-bg border border-dark-border text-base sm:text-xs text-white focus:outline-none focus:border-brand-500"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={minutesId} className="text-[11px] text-dark-muted">Minutos (0–59)</label>
          <input
            id={minutesId}
            type="text"
            inputMode="numeric"
            value={String(minutes)}
            aria-describedby={helpId}
            disabled={hours >= 24}
            onChange={(e) => onChangeMinutes(e.target.value)}
            onBlur={onBlurValidate}
            className="w-full px-2.5 py-1.5 min-h-[40px] bg-dark-bg border border-dark-border text-base sm:text-xs text-white focus:outline-none focus:border-brand-500 disabled:opacity-50"
          />
        </div>
      </div>
    </div>
  );
};
