import React, { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { LIMITS, Topic } from '@oomfy/shared';

interface Props {
  catalog: Topic[];
  initialSelected: string[];
  isSaving: boolean;
  errorMessage?: string | null;
  isEditing?: boolean;
  onSave: (slugs: string[]) => Promise<unknown>;
  onSkip?: () => Promise<unknown>;
  onCancelEdit?: () => void;
}

export const TopicOnboardingCard: React.FC<Props> = ({
  catalog, initialSelected, isSaving, errorMessage, isEditing = false, onSave, onSkip, onCancelEdit,
}) => {
  const [selected, setSelected] = useState<string[]>(() => initialSelected.slice(0, LIMITS.TOPIC_ONBOARDING_MAX));

  useEffect(() => {
    setSelected(initialSelected.slice(0, LIMITS.TOPIC_ONBOARDING_MAX));
  }, [initialSelected]);

  if (catalog.length === 0) return null;

  const toggleTopic = (slug: string) => {
    setSelected((prev) => {
      if (prev.includes(slug)) return prev.filter((s) => s !== slug);
      if (prev.length >= LIMITS.TOPIC_ONBOARDING_MAX) return prev;
      return [...prev, slug];
    });
  };

  const isValidCount = selected.length >= LIMITS.TOPIC_ONBOARDING_MIN && selected.length <= LIMITS.TOPIC_ONBOARDING_MAX;

  return (
    <section
      aria-label="Selección de intereses para Para ti"
      className="p-4 border-b border-dark-border bg-dark-card/40 font-mono"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-brand-400">
          <Sparkles className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <h2 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider">
            {isEditing ? 'Ajustar tus temas' : 'Personaliza tu feed Para ti'}
          </h2>
        </div>
        {isEditing && onCancelEdit && (
          <button type="button" onClick={onCancelEdit} aria-label="Cerrar selector de temas" className="text-dark-muted hover:text-white p-1">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <p className="text-xs text-dark-muted font-sans mt-1">
        Elige entre {LIMITS.TOPIC_ONBOARDING_MIN} y {LIMITS.TOPIC_ONBOARDING_MAX} temas ({selected.length}/{LIMITS.TOPIC_ONBOARDING_MAX} seleccionados).
      </p>

      <div className="flex flex-wrap gap-1.5 mt-3">
        {catalog.map((topic) => {
          const active = selected.includes(topic.slug);
          return (
            <button
              key={topic.slug}
              type="button"
              aria-pressed={active}
              disabled={isSaving || (!active && selected.length >= LIMITS.TOPIC_ONBOARDING_MAX)}
              onClick={() => toggleTopic(topic.slug)}
              className={`px-2.5 py-1 text-xs border transition-colors cursor-pointer disabled:opacity-50 ${
                active
                  ? 'border-brand-400 bg-brand-500/20 text-brand-400 font-bold'
                  : 'border-dark-border bg-dark-bg text-dark-text hover:border-brand-500/60'
              }`}
            >
              #{topic.name}
            </button>
          );
        })}
      </div>

      {errorMessage && (
        <p role="alert" className="mt-2 text-xs text-red-400 font-sans">
          {errorMessage}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 mt-3">
        {!isEditing && onSkip && (
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void onSkip()}
            className="px-3 py-1.5 text-xs border border-dark-border text-dark-muted hover:text-white transition-colors"
          >
            Omitir por ahora
          </button>
        )}
        <button
          type="button"
          disabled={!isValidCount || isSaving}
          onClick={() => void onSave(selected).then(() => onCancelEdit?.())}
          className="px-3.5 py-1.5 text-xs font-bold uppercase bg-brand-500 hover:bg-brand-400 disabled:opacity-50 text-black pixel-button transition-colors"
        >
          {isSaving ? 'Guardando...' : 'Guardar intereses'}
        </button>
      </div>
    </section>
  );
};
