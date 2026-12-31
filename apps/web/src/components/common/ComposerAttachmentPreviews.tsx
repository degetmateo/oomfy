import React, { useEffect, useMemo, useState } from 'react';
import { Crop, X } from 'lucide-react';
import { MediaWarning } from '@oomfy/shared';
import { MediaWarningFlagMenu } from './MediaWarningFlagMenu.js';
import { isEditableImageFile } from '../../hooks/useChatImageCrop.js';

interface Props {
  files: File[];
  gifs: string[];
  fileWarnings?: (MediaWarning | null)[];
  gifWarnings?: (MediaWarning | null)[];
  onRemoveFile: (index: number) => void;
  onRemoveGif: (index: number) => void;
  onEditFile?: (index: number) => void;
  onChangeFileWarning?: (index: number, warning: MediaWarning | null) => void;
  onChangeGifWarning?: (index: number, warning: MediaWarning | null) => void;
  variant?: 'default' | 'compact';
}

export const ComposerAttachmentPreviews: React.FC<Props> = ({
  files,
  gifs,
  fileWarnings,
  gifWarnings,
  onRemoveFile,
  onRemoveGif,
  onEditFile,
  onChangeFileWarning,
  onChangeGifWarning,
  variant = 'default',
}) => {
  const fileUrls = useMemo(
    () => files.map((f) => (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(f) : '')),
    [files]
  );
  const [failedFileIndices, setFailedFileIndices] = useState<Set<number>>(() => new Set());

  useEffect(() => { setFailedFileIndices(new Set()); }, [files]);

  useEffect(() => {
    return () => {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        fileUrls.forEach((url) => { if (url) URL.revokeObjectURL(url); });
      }
    };
  }, [fileUrls]);

  if (files.length === 0 && gifs.length === 0) return null;

  const isCompact = variant === 'compact';
  const wrapClass = isCompact
    ? 'p-2 border-b border-dark-border/40 flex items-center gap-2 overflow-x-auto bg-dark-bg/80 font-mono'
    : 'flex flex-wrap gap-2 my-2 font-mono';
  const thumbClass = isCompact
    ? 'relative w-14 h-14 rounded border border-dark-border overflow-hidden flex-shrink-0'
    : 'relative w-20 h-20 border border-dark-border overflow-hidden bg-dark-card';

  return (
    <div className={wrapClass}>
      {files.map((file, i) => {
        const warning = fileWarnings?.[i] ?? null;
        const displayName = file.name || `imagen ${i + 1}`;
        const canEdit = Boolean(onEditFile && isEditableImageFile(file));
        const mediaContent = fileUrls[i] && !failedFileIndices.has(i) ? (
          <img
            src={fileUrls[i]}
            alt={displayName}
            onError={() => setFailedFileIndices((prev) => new Set(prev).add(i))}
            className={`w-full h-full object-cover ${warning ? 'blur-[3px] brightness-75' : ''}`}
          />
        ) : (
          <span className="flex items-center justify-center w-full h-full px-1 text-[10px] text-brand-400 truncate">
            {displayName}
          </span>
        );
        return (
          <div key={`${displayName}-${i}`} className={`${thumbClass} ${canEdit ? 'hover:border-brand-500 transition-colors' : ''}`}>
            {canEdit ? (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onEditFile?.(i); }}
                aria-label={`Recortar ${displayName}`}
                title="Recortar imagen"
                className="block w-full h-full p-0 border-0 bg-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400"
              >
                {mediaContent}
              </button>
            ) : mediaContent}
            {canEdit && (
              <span aria-hidden="true" className={`pointer-events-none absolute left-0.5 bg-black/80 text-brand-400 p-0.5 rounded-sm ${isCompact ? 'bottom-0.5' : warning ? 'bottom-7' : 'bottom-4'}`}>
                <Crop className="w-2.5 h-2.5" />
              </span>
            )}
            {onChangeFileWarning && !isCompact && (
              <MediaWarningFlagMenu
                warning={warning}
                onChange={(next) => onChangeFileWarning(i, next)}
                itemLabel={displayName}
              />
            )}
            {warning && !isCompact && (
              <span className="absolute inset-x-0 bottom-3.5 bg-amber-500/95 px-1 text-[9px] font-bold text-black truncate text-center uppercase">
                {warning === 'spoiler' ? 'Spoiler' : 'Sensible'}
              </span>
            )}
            {fileUrls[i] && !isCompact && (
              <span className="absolute bottom-0 inset-x-0 bg-black/80 px-1 text-[9px] text-brand-400 truncate text-center pointer-events-none">
                {displayName}
              </span>
            )}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onRemoveFile(i); }}
              aria-label={`Quitar ${displayName}`}
              className="absolute top-0 right-0 z-10 bg-black/80 text-white p-0.5 hover:bg-red-600"
              title="Quitar archivo"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        );
      })}
      {gifs.map((gif, i) => {
        const warning = gifWarnings?.[i] ?? null;
        return (
          <div key={`${gif}-${i}`} className={isCompact ? 'relative w-20 h-14 rounded border border-dark-border overflow-hidden flex-shrink-0' : thumbClass}>
            <img
              src={gif}
              alt="GIF"
              className={`w-full h-full object-cover ${warning ? 'blur-[3px] brightness-75' : ''}`}
            />
            {onChangeGifWarning && !isCompact && (
              <MediaWarningFlagMenu
                warning={warning}
                onChange={(next) => onChangeGifWarning(i, next)}
                itemLabel={`GIF ${i + 1}`}
              />
            )}
            {warning && !isCompact && (
              <span className="absolute bottom-0 inset-x-0 bg-amber-500/95 px-1 text-[9px] font-bold text-black truncate text-center uppercase">
                {warning === 'spoiler' ? 'Spoiler' : 'Sensible'}
              </span>
            )}
            <button
              type="button"
              onClick={() => onRemoveGif(i)}
              className="absolute top-0 right-0 z-10 bg-black/80 text-white p-0.5 hover:bg-red-600"
              title="Quitar GIF"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
