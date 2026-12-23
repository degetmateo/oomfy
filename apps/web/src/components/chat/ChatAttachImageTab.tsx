import React, { useEffect, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';

interface Props {
  files: File[];
  gifsCount: number;
  maxTotal: number;
  remainingSlots: number;
  onPickImages: () => void;
  onRemoveFile: (index: number) => void;
}

export const ChatAttachImageTab: React.FC<Props> = ({
  files,
  gifsCount,
  maxTotal,
  remainingSlots,
  onPickImages,
  onRemoveFile,
}) => {
  const [previews, setPreviews] = useState<string[]>([]);
  const [failedIndices, setFailedIndices] = useState<Set<number>>(() => new Set());

  useEffect(() => {
    setFailedIndices(new Set());
    const urls = files.map((file) =>
      typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : ''
    );
    setPreviews(urls);
    return () => {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        urls.forEach((u) => { if (u) URL.revokeObjectURL(u); });
      }
    };
  }, [files]);

  const usedSlots = files.length + gifsCount;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between text-[11px] text-dark-muted">
        <span>Imágenes adjuntas</span>
        <span>{usedSlots}/{maxTotal} adjuntos</span>
      </div>

      <button
        type="button"
        disabled={remainingSlots <= 0}
        onClick={onPickImages}
        className="w-full min-h-[48px] px-3 py-2 border border-dashed border-brand-500/60 bg-dark-bg hover:bg-brand-500/10 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors"
      >
        <ImagePlus className="w-4 h-4 text-brand-400" aria-hidden="true" />
        <span>{remainingSlots > 0 ? 'Elegir imágenes' : 'Límite de adjuntos alcanzado'}</span>
      </button>

      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {files.map((file, idx) => (
            <div key={`${file.name}-${idx}`} className="relative w-16 h-16 border border-dark-border bg-dark-bg overflow-hidden">
              {previews[idx] && !failedIndices.has(idx) ? (
                <img src={previews[idx]} alt={file.name} onError={() => setFailedIndices((prev) => new Set(prev).add(idx))} className="w-full h-full object-cover" />
              ) : (
                <span className="flex items-center justify-center w-full h-full px-1 text-[9px] text-brand-400 truncate">{file.name}</span>
              )}
              <button
                type="button"
                onClick={() => onRemoveFile(idx)}
                aria-label={`Quitar ${file.name}`}
                className="absolute top-0.5 right-0.5 p-0.5 bg-black/80 text-white hover:text-red-400"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
