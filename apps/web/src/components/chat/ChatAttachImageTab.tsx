import React, { useEffect, useState } from 'react';
import { ClipboardPaste, Crop, ImagePlus, X } from 'lucide-react';
import { isEditableImageFile } from '../../hooks/useChatImageCrop.js';

interface Props {
  files: File[];
  gifsCount: number;
  maxTotal: number;
  remainingSlots: number;
  onPickImages: () => void;
  onRemoveFile: (index: number) => void;
  onPasteFromClipboard?: () => void;
  onEditFile?: (index: number) => void;
}

export const ChatAttachImageTab: React.FC<Props> = ({
  files,
  gifsCount,
  maxTotal,
  remainingSlots,
  onPickImages,
  onRemoveFile,
  onPasteFromClipboard,
  onEditFile,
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
  const canReadClipboard = Boolean(
    onPasteFromClipboard &&
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.read === 'function'
  );

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between text-[11px] text-dark-muted">
        <span>Imágenes adjuntas</span>
        <span>{usedSlots}/{maxTotal} adjuntos</span>
      </div>

      <div className={canReadClipboard ? 'grid grid-cols-2 gap-2' : 'flex flex-col'}>
        <button
          type="button"
          disabled={remainingSlots <= 0}
          onClick={onPickImages}
          className="w-full min-h-[48px] px-3 py-2 border border-dashed border-brand-500/60 bg-dark-bg hover:bg-brand-500/10 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors"
        >
          <ImagePlus className="w-4 h-4 text-brand-400 flex-shrink-0" aria-hidden="true" />
          <span>{remainingSlots > 0 ? 'Elegir imágenes' : 'Límite alcanzado'}</span>
        </button>
        {canReadClipboard && (
          <button
            type="button"
            disabled={remainingSlots <= 0}
            onClick={onPasteFromClipboard}
            className="w-full min-h-[48px] px-3 py-2 border border-dark-border bg-dark-bg hover:border-brand-500/60 hover:bg-brand-500/10 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <ClipboardPaste className="w-4 h-4 text-brand-400 flex-shrink-0" aria-hidden="true" />
            <span>Pegar del portapapeles</span>
          </button>
        )}
      </div>

      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {files.map((file, idx) => {
            const canEdit = Boolean(onEditFile && isEditableImageFile(file));
            const thumb = previews[idx] && !failedIndices.has(idx) ? (
              <img src={previews[idx]} alt={file.name} onError={() => setFailedIndices((prev) => new Set(prev).add(idx))} className="w-full h-full object-cover" />
            ) : (
              <span className="flex items-center justify-center w-full h-full px-1 text-[9px] text-brand-400 truncate">{file.name}</span>
            );
            return (
              <div key={`${file.name}-${idx}`} className={`relative w-16 h-16 border border-dark-border bg-dark-bg overflow-hidden ${canEdit ? 'hover:border-brand-500 transition-colors' : ''}`}>
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => onEditFile?.(idx)}
                    aria-label={`Recortar ${file.name}`}
                    title="Recortar imagen"
                    className="block w-full h-full p-0 border-0 bg-transparent cursor-pointer"
                  >
                    {thumb}
                  </button>
                ) : thumb}
                {canEdit && (
                  <span aria-hidden="true" className="pointer-events-none absolute bottom-0.5 left-0.5 p-0.5 bg-black/80 text-brand-400 rounded-sm">
                    <Crop className="w-2.5 h-2.5" />
                  </span>
                )}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onRemoveFile(idx); }}
                  aria-label={`Quitar ${file.name}`}
                  className="absolute top-0.5 right-0.5 p-0.5 bg-black/80 text-white hover:text-red-400 z-10"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
