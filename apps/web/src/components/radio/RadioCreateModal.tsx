import React, { useEffect, useId, useRef, useState } from 'react';
import { Radio, X } from 'lucide-react';
import { useDarkOverlayChrome } from '../../hooks/useDarkOverlayChrome.js';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey.js';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (input: {
    title: string;
    description?: string;
    initialTrackUrl?: string;
    idempotencyKey?: string;
  }) => Promise<unknown>;
}

export const RadioCreateModal: React.FC<Props> = ({ isOpen, onClose, onCreate }) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  useDarkOverlayChrome(isOpen, { mode: 'scrim', opacity: 0.8 });
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [initialTrackUrl, setInitialTrackUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idem = useIdempotencyKey('radio-create', `${isOpen}|${title}|${description}|${initialTrackUrl}`);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [isOpen]);

  // Fallback obligatorio de light-dismiss para navegadores sin HTMLDialogElement.closedBy (e.g. Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || ('closedBy' in HTMLDialogElement.prototype)) return;
    const onBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        if (typeof dialog.close === 'function') dialog.close();
        else onClose();
      }
    };
    dialog.addEventListener('click', onBackdropClick);
    return () => dialog.removeEventListener('click', onBackdropClick);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        title: title.trim(),
        description: description.trim() || undefined,
        initialTrackUrl: initialTrackUrl.trim() || undefined,
        idempotencyKey: idem.getKey(),
      });
      idem.rotate();
      setTitle('');
      setDescription('');
      setInitialTrackUrl('');
      onClose();
    } catch (err: any) {
      setError(err?.message || 'No se pudo iniciar la radio.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="m-auto w-full max-w-md p-0 bg-dark-bg text-dark-text border-2 border-dark-border shadow-pixel font-mono backdrop:bg-black/80"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-dark-border bg-dark-card/60">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-brand-400" aria-hidden="true" />
          <h2 id={titleId} className="text-xs font-bold uppercase tracking-wider text-white">
            Iniciar Radio Oomfy
          </h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Cerrar" className="p-1 text-dark-muted hover:text-white">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="p-4 flex flex-col gap-3">
        <div>
          <label htmlFor="radio-create-title" className="block text-[11px] font-bold uppercase text-dark-muted mb-1">
            Título de la sala *
          </label>
          <input
            id="radio-create-title"
            type="text"
            required
            maxLength={60}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Lo-fi nocturno para programar"
            className="w-full px-3 py-2 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500"
          />
        </div>

        <div>
          <label htmlFor="radio-create-desc" className="block text-[11px] font-bold uppercase text-dark-muted mb-1">
            Descripción (opcional)
          </label>
          <input
            id="radio-create-desc"
            type="text"
            maxLength={160}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Vibes, género musical o temática"
            className="w-full px-3 py-2 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500"
          />
        </div>

        <div>
          <label htmlFor="radio-create-track" className="block text-[11px] font-bold uppercase text-dark-muted mb-1">
            Enlace o ID de YouTube inicial o playlist (opcional)
          </label>
          <input
            id="radio-create-track"
            type="text"
            maxLength={300}
            value={initialTrackUrl}
            onChange={(e) => setInitialTrackUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=... o playlist?list=..."
            className="w-full px-3 py-2 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500"
          />
        </div>

        {error && <p role="alert" className="text-[11px] text-red-400 font-sans">{error}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-dark-border">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-bold border border-dark-border text-dark-muted hover:text-white"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting || title.trim().length < 2}
            className="px-4 py-1.5 text-xs font-bold bg-brand-500 text-black hover:bg-brand-400 disabled:opacity-50 pixel-button uppercase"
          >
            {submitting ? 'Creando...' : 'Salir al aire'}
          </button>
        </div>
      </form>
    </dialog>
  );
};
