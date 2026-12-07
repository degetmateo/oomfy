import React from 'react';
import { Plus } from 'lucide-react';
import { LIMITS } from '@oomfy/shared';

interface Props {
  count: number;
  isSubmitting: boolean;
  hasEmptyWarning: boolean;
  hasBlockedModal: boolean;
  onAddNext: () => void;
}

export const ThreadComposerFooter: React.FC<Props> = ({
  count,
  isSubmitting,
  hasEmptyWarning,
  hasBlockedModal,
  onAddNext,
}) => {
  const atLimit = count >= LIMITS.THREAD_POSTS_MAX;

  return (
    <div className="sticky bottom-0 z-20 -mx-3 sm:-mx-4 px-3 sm:px-4 pt-2.5 pb-1 mt-2 border-t border-dark-border bg-dark-bg/95 backdrop-blur-sm flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[11px] font-bold text-brand-400 uppercase tracking-wider">
          Hilo · {count}/{LIMITS.THREAD_POSTS_MAX}
        </span>
        <span role="status" aria-live="polite" className="text-[11px] text-amber-400 truncate">
          {hasEmptyWarning ? 'Completa o elimina las publicaciones vacías.' : ''}
        </span>
      </div>
      <div className="flex items-center gap-2 ml-auto">
        <button
          type="button"
          onClick={onAddNext}
          disabled={atLimit || isSubmitting}
          aria-label="Añadir otra publicación al hilo"
          title={atLimit ? `Máximo ${LIMITS.THREAD_POSTS_MAX} publicaciones` : 'Añadir otra publicación al hilo'}
          className="min-w-8 min-h-8 p-1.5 border border-dark-border text-brand-400 hover:bg-brand-500/15 hover:border-brand-500 disabled:opacity-40 transition-colors flex items-center justify-center"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="submit"
          disabled={isSubmitting || hasBlockedModal}
          className="px-4 py-1.5 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-black font-bold text-xs uppercase tracking-wider pixel-button transition-colors"
        >
          {isSubmitting ? 'Publicando hilo...' : 'Publicar hilo'}
        </button>
      </div>
    </div>
  );
};
