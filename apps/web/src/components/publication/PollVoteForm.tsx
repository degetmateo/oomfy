import React, { useId, useState } from 'react';
import { PollOption } from '@oomfy/shared';

interface Props {
  options: PollOption[];
  isOptimistic: boolean;
  isSubmitting: boolean;
  onVote: (optionId: string) => Promise<void>;
}

export const PollVoteForm: React.FC<Props> = ({ options, isOptimistic, isSubmitting, onVote }) => {
  const groupId = useId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [needsSelection, setNeedsSelection] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isSubmitting || isOptimistic) return;
    if (!selectedId) {
      setNeedsSelection(true);
      return;
    }
    await onVote(selectedId);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Opciones de encuesta</legend>
        {options.map((opt) => {
          const radioId = `${groupId}-${opt.id}`;
          const checked = selectedId === opt.id;
          return (
            <div key={opt.id}>
              <input
                id={radioId}
                type="radio"
                name={`poll-${groupId}`}
                value={opt.id}
                checked={checked}
                disabled={isOptimistic || isSubmitting}
                onChange={() => { setSelectedId(opt.id); setNeedsSelection(false); }}
                className="sr-only peer"
              />
              <label
                htmlFor={radioId}
                className={`flex items-center gap-2.5 px-3 py-2 min-h-[44px] border cursor-pointer font-sans text-sm transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-brand-500 ${
                  checked
                    ? 'border-brand-500 bg-brand-500/15 text-white font-bold'
                    : 'border-dark-border bg-dark-bg hover:border-brand-500/60 text-dark-text'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                    checked ? 'border-brand-500' : 'border-dark-muted'
                  }`}
                >
                  {checked && <span className="w-2 h-2 rounded-full bg-brand-500" />}
                </span>
                <span className="break-words">{opt.text}</span>
              </label>
            </div>
          );
        })}
      </fieldset>
      {needsSelection && (
        <p role="alert" className="text-xs text-amber-400 font-sans">Selecciona una opción antes de votar.</p>
      )}
      <div className="flex justify-end pt-0.5">
        <button
          type="submit"
          disabled={isSubmitting || isOptimistic}
          className="px-4 py-1.5 min-h-[36px] bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-black font-bold text-xs uppercase tracking-wider pixel-button"
        >
          {isSubmitting ? 'Enviando...' : 'Votar'}
        </button>
      </div>
    </form>
  );
};
