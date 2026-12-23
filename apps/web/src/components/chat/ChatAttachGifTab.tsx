import React, { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { ApiClient } from '../../services/api.js';
import { CachedMediaImage } from '../common/CachedMediaImage.js';

interface Props {
  isActive: boolean;
  gifsCount: number;
  remainingSlots: number;
  onSelectGif: (url: string) => void;
}

export const ChatAttachGifTab: React.FC<Props> = ({ isActive, gifsCount, remainingSlots, onSelectGif }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const searchId = useId();
  const isLimitReached = gifsCount >= 1 || remainingSlots <= 0;

  const { data, isLoading } = useQuery<{ success: boolean; data: any[] }>({
    queryKey: ['klipy-gifs', searchTerm],
    queryFn: () => ApiClient.get(`/aux/gifs?q=${encodeURIComponent(searchTerm)}&limit=24`),
    enabled: isActive,
  });

  if (isLimitReached) {
    return (
      <div className="py-6 px-3 text-center text-xs text-dark-muted border border-dark-border bg-dark-bg/50">
        {gifsCount >= 1
          ? 'Ya adjuntaste 1 GIF (máx. 1 por mensaje).'
          : 'Alcanzaste el límite de archivos adjuntos.'}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">Buscar GIFs</label>
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-3 text-dark-muted" aria-hidden="true" />
        <input
          id={searchId}
          type="search"
          enterKeyHint="search"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); } }}
          placeholder="Buscar GIFs..."
          className="w-full pl-8 pr-8 py-1.5 min-h-[38px] bg-dark-bg border border-dark-border text-base sm:text-xs text-white focus:outline-none focus:border-brand-500 font-sans"
        />
        {searchTerm && (
          <button
            type="button"
            onClick={() => setSearchTerm('')}
            aria-label="Limpiar búsqueda de GIFs"
            className="absolute right-2 top-2.5 text-dark-muted hover:text-white"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="max-h-48 overflow-y-auto grid grid-cols-2 gap-1.5 content-start p-0.5">
        {isLoading ? (
          <div className="col-span-full py-8 text-center text-xs text-dark-muted">Cargando GIFs...</div>
        ) : data?.data && data.data.length > 0 ? (
          data.data.map((gif: any) => (
            <button
              key={gif.id}
              type="button"
              aria-label={gif.title ? `Seleccionar GIF: ${gif.title}` : 'Seleccionar GIF'}
              onClick={() => onSelectGif(gif.url)}
              className="h-24 bg-dark-bg border border-dark-border overflow-hidden hover:border-brand-500 p-0"
            >
              <CachedMediaImage
                src={gif.preview_url || gif.url}
                alt={gif.title || 'GIF'}
                errorVariant="compact"
                errorLabel="Error"
                allowRetry={false}
                wrapperClassName="relative w-full h-full overflow-hidden"
                className="w-full h-full object-cover"
              />
            </button>
          ))
        ) : (
          <div className="col-span-full py-8 text-center text-xs text-dark-muted">No se encontraron GIFs.</div>
        )}
      </div>
    </div>
  );
};
