import React, { useId } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { LIMITS } from '@oomfy/shared';
import { PollDurationSelector } from './PollDurationSelector.js';

interface Props {
  options: string[];
  hours: number;
  minutes: number;
  durationMinutes: number;
  validationError: string | null;
  showError: boolean;
  onUpdateOption: (index: number, value: string) => void;
  onAddOption: () => void;
  onRemoveOption: (index: number) => void;
  onChangeHours: (val: string) => void;
  onChangeMinutes: (val: string) => void;
  onSelectPreset: (minutes: number) => void;
  onBlurValidate: () => void;
  onClose: () => void;
}

export const PollComposerPanel: React.FC<Props> = ({
  options, hours, minutes, durationMinutes, validationError, showError,
  onUpdateOption, onAddOption, onRemoveOption, onChangeHours, onChangeMinutes,
  onSelectPreset, onBlurValidate, onClose,
}) => {
  const baseId = useId();
  const canAdd = options.length < LIMITS.POLL_OPTIONS_MAX;
  const canRemove = options.length > LIMITS.POLL_OPTIONS_MIN;

  return (
    <fieldset className="mt-2.5 p-3 border border-dark-border bg-dark-card/50 flex flex-col gap-2.5 font-mono">
      <div className="flex items-center justify-between gap-2">
        <legend className="text-xs font-bold uppercase tracking-wider text-brand-400">
          Encuesta ({options.length}/{LIMITS.POLL_OPTIONS_MAX})
        </legend>
        <button
          type="button"
          onClick={onClose}
          aria-label="Quitar encuesta"
          className="inline-flex items-center gap-1 text-[11px] text-dark-muted hover:text-red-400 px-1.5 py-0.5"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Quitar</span>
        </button>
      </div>

      <div className="flex flex-col gap-2">
        {options.map((opt, idx) => {
          const inputId = `${baseId}-opt-${idx}`;
          const invalid = showError && !opt.trim();
          return (
            <div key={inputId} className="flex items-center gap-2">
              <label htmlFor={inputId} className="sr-only">Opción {idx + 1}</label>
              <input
                id={inputId}
                type="text"
                value={opt}
                maxLength={LIMITS.POLL_OPTION_TEXT_MAX}
                placeholder={`Opción ${idx + 1}`}
                aria-invalid={invalid || undefined}
                onChange={(e) => onUpdateOption(idx, e.target.value)}
                onBlur={onBlurValidate}
                className="flex-1 min-w-0 px-2.5 py-2 min-h-[42px] bg-dark-bg border border-dark-border text-base sm:text-sm text-white focus:outline-none focus:border-brand-500 font-sans"
              />
              {canRemove && (
                <button
                  type="button"
                  onClick={() => onRemoveOption(idx)}
                  aria-label={`Eliminar opción ${idx + 1}`}
                  className="p-2 min-h-[42px] min-w-[42px] flex items-center justify-center border border-dark-border bg-dark-bg text-dark-muted hover:text-red-400"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        disabled={!canAdd}
        onClick={onAddOption}
        className="self-start inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-dark-border bg-dark-bg text-brand-400 hover:border-brand-500 disabled:opacity-40"
      >
        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Añadir opción</span>
      </button>

      <PollDurationSelector
        hours={hours}
        minutes={minutes}
        durationMinutes={durationMinutes}
        onChangeHours={onChangeHours}
        onChangeMinutes={onChangeMinutes}
        onSelectPreset={onSelectPreset}
        onBlurValidate={onBlurValidate}
      />

      {showError && validationError && (
        <p role="alert" aria-live="polite" className="text-xs text-red-400 font-sans">
          {validationError}
        </p>
      )}
    </fieldset>
  );
};
