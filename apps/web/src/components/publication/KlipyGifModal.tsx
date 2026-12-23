import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { X, Search } from 'lucide-react';
import { ApiClient } from '../../services/api.js';
import { CachedMediaImage } from '../common/CachedMediaImage.js';
import { useDarkOverlayChrome } from '../../hooks/useDarkOverlayChrome.js';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (gifUrl: string) => void;
}

export const KlipyGifModal: React.FC<Props> = ({ isOpen, onClose, onSelect }) => {
  const [searchTerm, setSearchTerm] = useState('');
  useDarkOverlayChrome(isOpen, { mode: 'scrim', opacity: 0.8 });

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const { data, isLoading } = useQuery<{ success: boolean; data: any[] }>({
    queryKey: ['klipy-gifs', searchTerm],
    queryFn: () => ApiClient.get(`/aux/gifs?q=${encodeURIComponent(searchTerm)}&limit=24`),
    enabled: isOpen,
  });

  if (!isOpen) return null;

  const modal = (
    <div
      onClick={(e) => { e.stopPropagation(); onClose(); }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.stopPropagation(); }}
      onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); }}
      role="dialog" aria-modal="true" aria-labelledby="klipy-gif-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 font-mono"
    >
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg bg-dark-card border-2 border-dark-border shadow-pixel flex flex-col h-[34rem] max-h-[85vh] overflow-hidden">
        <div className="flex items-center justify-between p-3 border-b-2 border-dark-border bg-dark-bg">
          <h2 id="klipy-gif-modal-title" className="font-bold text-white text-xs tracking-wider uppercase">Seleccionar GIF (Klipy)</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="p-1 hover:bg-dark-border text-white">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-3 border-b border-dark-border bg-dark-bg">
          <div className="relative">
            <label htmlFor="klipy-gif-search" className="sr-only">Buscar GIFs</label>
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-dark-muted" aria-hidden="true" />
            <input
              id="klipy-gif-search" name="gifSearch" type="search" enterKeyHint="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); } }}
              placeholder="Buscar GIFs..."
              className="w-full pl-9 pr-3 py-1.5 bg-dark-input border border-dark-border text-xs text-white outline-none focus:border-brand-500"
            />
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3 grid grid-cols-2 sm:grid-cols-3 gap-2 content-start">
          {isLoading ? (
            <div className="col-span-full py-12 text-center text-xs text-dark-muted">Cargando GIFs...</div>
          ) : data?.data && data.data.length > 0 ? (
            data.data.map((gif: any) => (
              <button
                key={gif.id}
                type="button"
                aria-label={gif.title ? `Seleccionar GIF: ${gif.title}` : 'Seleccionar GIF'}
                onClick={() => { onSelect(gif.url); onClose(); }}
                className="h-28 bg-dark-bg border border-dark-border overflow-hidden cursor-pointer hover:border-brand-500 group p-0"
              >
                <CachedMediaImage
                  src={gif.preview_url || gif.url}
                  alt={gif.title || 'GIF'}
                  errorVariant="compact"
                  errorLabel="Error"
                  allowRetry={false}
                  wrapperClassName="relative w-full h-full overflow-hidden"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
              </button>
            ))
          ) : (
            <div className="col-span-full py-12 text-center text-xs text-dark-muted">No se encontraron GIFs.</div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};

