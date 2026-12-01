import React, { useState, useId, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BarChart2 } from 'lucide-react';
import { LIMITS, Publication } from '@oomfy/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { ComposerAttachmentPreviews } from '../common/ComposerAttachmentPreviews.js';
import { ComposerDropFeedback, ComposerDropOverlay } from '../common/ComposerDropOverlay.js';
import { PublicationQuotedPreview } from './PublicationQuotedPreview.js';
import { PublicationComposerToolbar } from './PublicationComposerToolbar.js';
import { PollComposerPanel } from './PollComposerPanel.js';
import { useComposerMedia } from '../../hooks/useComposerMedia.js';
import { usePollComposer } from '../../hooks/usePollComposer.js';
import { buildPublicationFormData } from '../../utils/publicationFormHelper.js';
import { submitOptimisticPublication } from '../../controllers/optimisticPublicationHelpers.js';

interface Props {
  onCreated?: () => void;
  autoFocus?: boolean;
  quotedPublication?: Publication | null;
  onRemoveQuoted?: () => void;
}

export const PublicationCreator: React.FC<Props> = ({ onCreated, autoFocus = false, quotedPublication, onRemoveQuoted }) => {
  const queryClient = useQueryClient();
  const inputId = useId();
  const { isAuthenticated, user } = useAuthStore();
  const [content, setContent] = useState('');
  const [isGifOpen, setIsGifOpen] = useState(false);
  const submittingRef = useRef(false);
  const maxLen = user?.role === 'admin' ? undefined : LIMITS.POST_CONTENT_MAX;
  const media = useComposerMedia({ allowCrop: true, cropTitle: 'Recortar imagen', maxGifs: 4, maxTotal: 4, maxLength: maxLen });
  const poll = usePollComposer();

  if (!isAuthenticated) return null;

  const hasContent = Boolean(content.trim() || media.files.length > 0 || media.gifs.length > 0 || quotedPublication || poll.isEnabled);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasContent || submittingRef.current || media.cropQueue.isCropping || isGifOpen) return;
    if (poll.isEnabled && !poll.isValid) {
      poll.markTouched();
      return;
    }
    submittingRef.current = true;
    const trimmed = content.trim();
    const pollPayload = poll.toPayload();
    const formData = buildPublicationFormData({
      content: trimmed,
      files: media.files,
      gifs: media.gifs,
      fileWarnings: media.fileWarnings,
      gifWarnings: media.gifWarnings,
      quotedPublication,
      poll: pollPayload,
    });

    submitOptimisticPublication(
      queryClient,
      formData,
      user,
      {
        content: trimmed,
        files: [...media.files],
        gifs: [...media.gifs],
        fileWarnings: [...media.fileWarnings],
        gifWarnings: [...media.gifWarnings],
        poll: pollPayload,
      },
      quotedPublication
    );
    setContent('');
    media.clearMedia();
    poll.reset();
    onRemoveQuoted?.();
    onCreated?.();
    submittingRef.current = false;
  };

  return (
    <form onSubmit={handleSubmit} {...media.dragProps} className="relative p-3 sm:p-4 border-b border-dark-border bg-dark-bg font-mono">
      <ComposerDropOverlay isDragging={media.isDraggingMedia} remainingSlots={media.remainingSlots} maxTotal={media.maxTotal} />
      <label htmlFor={inputId} className="sr-only">
        {quotedPublication ? 'Añade un comentario' : '¿Qué estás pensando?'}
      </label>
      <textarea
        id={inputId}
        name="content"
        ref={media.attachTextareaRef}
        autoFocus={autoFocus}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onPaste={media.handlePaste}
        placeholder={quotedPublication ? 'Añade un comentario...' : '¿Qué estás pensando?'}
        rows={3}
        maxLength={maxLen}
        style={{ fieldSizing: 'content' } as React.CSSProperties}
        className="w-full bg-transparent resize-none focus:outline-none text-white text-sm placeholder-dark-muted font-sans min-h-[4.5rem] max-h-80 overflow-y-hidden"
      />
      {quotedPublication && <PublicationQuotedPreview quotedPublication={quotedPublication} onRemove={onRemoveQuoted} />}
      <ComposerDropFeedback message={media.dropFeedback} />
      <ComposerAttachmentPreviews
        files={media.files} gifs={media.gifs} fileWarnings={media.fileWarnings} gifWarnings={media.gifWarnings}
        onRemoveFile={media.removeFile} onRemoveGif={media.removeGif}
        onChangeFileWarning={media.setFileWarning} onChangeGifWarning={media.setGifWarning}
      />
      {poll.isEnabled && (
        <PollComposerPanel
          options={poll.options} hours={poll.hours} minutes={poll.minutes} durationMinutes={poll.durationMinutes}
          validationError={poll.validationError} showError={poll.touched}
          onUpdateOption={poll.updateOption} onAddOption={poll.addOption} onRemoveOption={poll.removeOption}
          onChangeHours={poll.setHours} onChangeMinutes={poll.setMinutes} onSelectPreset={poll.applyPreset}
          onBlurValidate={poll.markTouched} onClose={poll.toggle}
        />
      )}
      <PublicationComposerToolbar
        content={content} onChangeContent={setContent} media={media} isSubmitting={false}
        hasContent={hasContent} submitLabel="Publicar" submittingLabel="Publicando..." cropTitle="Recortar imagen"
        onGifModalChange={setIsGifOpen}
        extraActions={(
          <button
            type="button"
            onClick={poll.toggle}
            aria-label="Encuesta"
            aria-pressed={poll.isEnabled}
            title="Encuesta"
            className={`p-1.5 transition-colors border ${
              poll.isEnabled
                ? 'text-brand-400 border-brand-500/50 bg-brand-500/10'
                : 'border-transparent hover:text-brand-400 hover:border-dark-border'
            }`}
          >
            <BarChart2 className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      />
    </form>
  );
};
