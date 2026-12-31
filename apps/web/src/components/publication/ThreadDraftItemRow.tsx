import React, { useId } from 'react';
import { X } from 'lucide-react';
import { MediaWarning, Publication, PublicUser } from '@oomfy/shared';
import { PixelAvatar } from '../common/PixelAvatar.js';
import { ComposerAttachmentPreviews } from '../common/ComposerAttachmentPreviews.js';
import { ComposerDropFeedback } from '../common/ComposerDropOverlay.js';
import { PublicationQuotedPreview } from './PublicationQuotedPreview.js';
import { PollComposerPanel } from './PollComposerPanel.js';
import { PublicationComposerToolbar } from './PublicationComposerToolbar.js';
import { ThreadDraftItem } from '../../utils/threadFormHelper.js';

interface Props {
  item: ThreadDraftItem;
  index: number;
  total: number;
  isActive: boolean;
  isThreadMode: boolean;
  user: PublicUser | null;
  maxLen?: number;
  autoFocus?: boolean;
  invalid?: boolean;
  quotedPublication?: Publication | null; onRemoveQuoted?: () => void; poll?: any; media: any;
  isSubmitting: boolean; hasSingleContent: boolean; onSelect: () => void; onChangeContent: (val: string) => void;
  onRemoveItem: () => void; onRemoveFile: (fileIdx: number) => void; onEditFile: (fileIdx: number) => void; onRemoveGif: (gifIdx: number) => void;
  onChangeFileWarning: (fileIdx: number, w: MediaWarning | null) => void; onChangeGifWarning: (gifIdx: number, w: MediaWarning | null) => void;
  onGifModalChange: (open: boolean) => void; isEditingCrop?: boolean; extraActions?: React.ReactNode; extraRightActions?: React.ReactNode;
}

export const ThreadDraftItemRow: React.FC<Props> = ({
  item, index, total, isActive, isThreadMode, user, maxLen, autoFocus, invalid,
  quotedPublication, onRemoveQuoted, poll, media, isSubmitting, hasSingleContent,
  onSelect, onChangeContent, onRemoveItem, onRemoveFile, onEditFile, onRemoveGif,
  onChangeFileWarning, onChangeGifWarning, onGifModalChange, isEditingCrop = false, extraActions, extraRightActions,
}) => {
  const inputId = useId();
  const isFirst = index === 0;
  const placeholder = isFirst ? (quotedPublication ? 'Añade un comentario...' : '¿Qué estás pensando?') : 'Añade otra publicación...';
  const labelText = isThreadMode ? `Publicación ${index + 1} de ${total}` : (quotedPublication ? 'Añade un comentario' : '¿Qué estás pensando?');

  const body = (
    <div className="flex-1 min-w-0">
      {isThreadMode && (
        <div className="flex items-center justify-between mb-1">
          <span className={`text-[10px] font-bold uppercase tracking-wider ${isActive ? 'text-brand-400' : 'text-dark-muted'}`}>
            {index + 1}/{total}
          </span>
          <button type="button" onClick={(e) => { e.stopPropagation(); onRemoveItem(); }} aria-label={`Eliminar publicación ${index + 1} del hilo`} title="Quitar publicación del hilo" className="min-w-6 min-h-6 p-1 text-dark-muted hover:text-red-400 transition-colors">
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
      <label htmlFor={inputId} className="sr-only">{labelText}</label>
      <textarea
        id={inputId} name={isThreadMode ? `content_${index}` : 'content'}
        ref={(el) => media.registerTextarea(item.id, el)}
        autoFocus={autoFocus && isFirst} value={item.content} maxLength={maxLen}
        aria-invalid={invalid ? 'true' : undefined}
        onFocus={onSelect} onChange={(e) => onChangeContent(e.target.value)}
        onPaste={(e) => { if (!isActive) onSelect(); media.handlePasteFor(item.id, e); }}
        placeholder={placeholder} rows={isThreadMode ? 2 : 3} style={{ fieldSizing: 'content' } as React.CSSProperties}
        className={`w-full bg-transparent resize-none focus:outline-none text-white text-sm placeholder-dark-muted font-sans ${isThreadMode ? 'min-h-[3.25rem]' : 'min-h-[4.5rem]'} max-h-80 overflow-y-hidden`}
      />
      {isFirst && quotedPublication && <PublicationQuotedPreview quotedPublication={quotedPublication} onRemove={onRemoveQuoted} />}
      {isActive && <ComposerDropFeedback message={media.dropFeedback} />}
      <ComposerAttachmentPreviews
        files={item.files} gifs={item.gifs} fileWarnings={item.fileWarnings} gifWarnings={item.gifWarnings}
        onRemoveFile={onRemoveFile} onRemoveGif={onRemoveGif} onEditFile={onEditFile}
        onChangeFileWarning={onChangeFileWarning} onChangeGifWarning={onChangeGifWarning}
      />
      {isFirst && poll?.isEnabled && (
        <PollComposerPanel
          options={poll.options} hours={poll.hours} minutes={poll.minutes} durationMinutes={poll.durationMinutes}
          validationError={poll.validationError} showError={poll.touched}
          onUpdateOption={poll.updateOption} onAddOption={poll.addOption} onRemoveOption={poll.removeOption}
          onChangeHours={poll.setHours} onChangeMinutes={poll.setMinutes} onSelectPreset={poll.applyPreset}
          onBlurValidate={poll.markTouched} onClose={poll.toggle}
        />
      )}
      {isActive && (
        <PublicationComposerToolbar
          content={item.content} onChangeContent={onChangeContent} media={media} isSubmitting={isSubmitting}
          hasContent={hasSingleContent} submitLabel="Publicar" submittingLabel="Publicando..."
          cropTitle="Recortar imagen" hideSubmit={isThreadMode} isEditingCrop={isEditingCrop} onGifModalChange={onGifModalChange}
          extraActions={isFirst ? extraActions : undefined} extraRightActions={!isThreadMode ? extraRightActions : undefined}
        />
      )}
    </div>
  );

  if (!isThreadMode) return body;
  return (
    <li aria-current={isActive ? 'step' : undefined} onClick={onSelect} className={`flex gap-3 transition-opacity ${isActive ? 'opacity-100' : 'opacity-65 hover:opacity-90 cursor-pointer'}`}>
      <div className="w-12 flex flex-col items-center flex-shrink-0" aria-hidden="true">
        {index > 0 && <div className="w-0.5 h-3 bg-dark-border -mt-1 mb-1" />}
        <PixelAvatar src={user?.icon_url} username={user?.username || 'user'} sizeClass="w-10 h-10" />
        {index < total - 1 && <div className={`w-0.5 flex-1 mt-1 min-h-4 ${isActive ? 'bg-brand-500/60' : 'bg-dark-border'}`} />}
      </div>
      <div className="flex-1 min-w-0 pb-3">{body}</div>
    </li>
  );
};
