import React, { useState, useId, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { LIMITS, Publication } from '@oomfy/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { ComposerAttachmentPreviews } from '../common/ComposerAttachmentPreviews.js';
import { ComposerDropFeedback, ComposerDropOverlay } from '../common/ComposerDropOverlay.js';
import { ImageCropperModal } from '../common/ImageCropperModal.js';
import { PublicationComposerToolbar } from './PublicationComposerToolbar.js';
import { PublicationReplyBanner } from './PublicationReplyBanner.js';
import { ReplyMentionsSelector } from './ReplyMentionsSelector.js';
import { useComposerMedia } from '../../hooks/useComposerMedia.js';
import { useChatImageCrop } from '../../hooks/useChatImageCrop.js';
import { useIdempotencyKey } from '../../hooks/useIdempotencyKey.js';
import { computeNextReplyMentions } from '../../utils/replyMentionHelpers.js';
import type { OptimisticMeta } from '../../controllers/optimisticPublicationHelpers.js';

interface Props {
  targetId: string;
  parentPublication?: Publication | null;
  onSubmit: (data: FormData, meta: OptimisticMeta) => void;
  isSubmitting?: boolean;
}

export const ReplyComposer: React.FC<Props> = ({ targetId, parentPublication, onSubmit, isSubmitting = false }) => {
  const inputId = useId();
  const { isAuthenticated, user } = useAuthStore();
  const [content, setContent] = useState('');
  const [isGifOpen, setIsGifOpen] = useState(false);
  const [excludedUsernames, setExcludedUsernames] = useState<string[]>([]);
  const submittingRef = useRef(false);
  const maxLen = user?.role === 'admin' ? undefined : LIMITS.POST_CONTENT_MAX;
  const media = useComposerMedia({ allowCrop: true, cropTitle: 'Recortar imagen de respuesta', maxGifs: 4, maxTotal: 4, maxLength: maxLen });
  const imageCrop = useChatImageCrop(media.files, media.replaceFile);

  useEffect(() => {
    if (!isSubmitting) submittingRef.current = false;
  }, [isSubmitting]);

  useEffect(() => {
    setExcludedUsernames([]);
  }, [targetId]);

  if (!isAuthenticated) {
    return (
      <div className="p-3 sm:p-4 border-b border-dark-border flex items-center justify-between bg-dark-bg font-mono text-xs">
        <span className="text-dark-muted">Inicia sesión para responder a esta publicación.</span>
        <Link to="/signin" className="px-3 py-1 bg-brand-500 text-black font-bold pixel-button">Iniciar sesión</Link>
      </div>
    );
  }

  const hasContent = Boolean(content.trim() || media.files.length > 0 || media.gifs.length > 0);
  const allReplyMentions = parentPublication
    ? computeNextReplyMentions(parentPublication, user?.id, user?.username)
    : [];
  const parentAuthorIdLower = parentPublication?.author?.id?.toLowerCase() || '';
  const parentAuthorUnameLower = parentPublication?.author?.username?.toLowerCase() || '';
  const removableUsernames = allReplyMentions
    .filter((m) => {
      const idMatch = parentAuthorIdLower && m.id && m.id.toLowerCase() === parentAuthorIdLower;
      const unameMatch = parentAuthorUnameLower && m.username.toLowerCase() === parentAuthorUnameLower;
      return !idMatch && !unameMatch;
    })
    .map((m) => m.username);
  const activeExcluded = excludedUsernames.filter((u) =>
    removableUsernames.some((r) => r.toLowerCase() === u.toLowerCase())
  );
  const idem = useIdempotencyKey(
    'reply',
    `${targetId}|${content}|${media.files.length}|${media.gifs.join(',')}|${activeExcluded.join(',')}`
  );

  const toggleExclude = (username: string) => {
    const lower = username.toLowerCase();
    setExcludedUsernames((prev) =>
      prev.some((u) => u.toLowerCase() === lower)
        ? prev.filter((u) => u.toLowerCase() !== lower)
        : [...prev, username]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasContent || isSubmitting || submittingRef.current || media.cropQueue.isCropping || imageCrop.isOpen || isGifOpen) return;
    submittingRef.current = true;
    const trimmed = content.trim();
    const formData = new FormData();
    formData.append('type', 'reply');
    formData.append('target_id', targetId);
    if (trimmed) formData.append('content', trimmed);
    media.files.forEach((img) => formData.append('images', img));
    if (media.fileWarnings.some(Boolean)) {
      formData.append('image_warnings', JSON.stringify(media.fileWarnings));
    }
    if (media.gifs.length > 0) {
      formData.append(
        'tenor',
        JSON.stringify(
          media.gifs.map((src, index) => ({
            src,
            index,
            ...(media.gifWarnings[index] ? { warning: media.gifWarnings[index] } : {}),
          }))
        )
      );
    }
    if (activeExcluded.length > 0) {
      formData.append('excluded_reply_mentions', JSON.stringify(activeExcluded));
    }
    onSubmit(formData, {
      content: trimmed,
      files: [...media.files],
      gifs: [...media.gifs],
      fileWarnings: [...media.fileWarnings],
      gifWarnings: [...media.gifWarnings],
      ...(activeExcluded.length > 0 ? { excludedReplyMentions: activeExcluded } : {}),
      idempotencyKey: idem.getKey(),
    });
    idem.rotate();
    setContent('');
    setExcludedUsernames([]);
    imageCrop.closeCropper();
    media.clearMedia();
    submittingRef.current = false;
  };

  return (
    <form onSubmit={handleSubmit} {...media.dragProps} className="relative p-3 sm:p-4 border-b border-dark-border bg-dark-bg font-mono">
      <ComposerDropOverlay
        isDragging={media.isDraggingMedia}
        remainingSlots={media.remainingSlots}
        maxTotal={media.maxTotal}
      />
      {allReplyMentions.length > 0 && (
        removableUsernames.length > 0 ? (
          <ReplyMentionsSelector
            mentions={allReplyMentions}
            parentAuthorId={parentPublication?.author?.id}
            parentAuthorUsername={parentPublication?.author?.username}
            excludedUsernames={activeExcluded}
            onToggleExclude={toggleExclude}
            onExcludeAllRemovable={() => setExcludedUsernames(removableUsernames)}
            onRestoreAll={() => setExcludedUsernames([])}
          />
        ) : (
          <div className="mb-2">
            <PublicationReplyBanner
              prefix="Respondiendo a"
              replyMentions={allReplyMentions}
              unmentionedUsernames={parentPublication?.unmentioned_usernames}
              parentPublicationId={targetId}
            />
          </div>
        )
      )}
      <label htmlFor={inputId} className="sr-only">Publicar tu respuesta</label>
      <textarea
        id={inputId} name="content" ref={media.attachTextareaRef} rows={2} value={content}
        onChange={(e) => setContent(e.target.value)} onPaste={media.handlePaste}
        placeholder="Publicar tu respuesta..." maxLength={maxLen}
        style={{ fieldSizing: 'content' } as React.CSSProperties}
        className="w-full bg-transparent resize-none focus:outline-none text-white text-sm placeholder-dark-muted font-sans min-h-[3.25rem] max-h-80 overflow-y-hidden"
      />
      <ComposerDropFeedback message={media.dropFeedback} />
      <ComposerAttachmentPreviews
        files={media.files}
        gifs={media.gifs}
        fileWarnings={media.fileWarnings}
        gifWarnings={media.gifWarnings}
        onRemoveFile={media.removeFile}
        onRemoveGif={media.removeGif}
        onEditFile={(idx) => { if (!media.cropQueue.isCropping) imageCrop.openCropper(idx); }}
        onChangeFileWarning={media.setFileWarning}
        onChangeGifWarning={media.setGifWarning}
      />
      <PublicationComposerToolbar
        content={content} onChangeContent={setContent} media={media} isSubmitting={isSubmitting}
        hasContent={hasContent} submitLabel="Responder" submittingLabel="Respondiendo..."
        cropTitle="Recortar imagen de respuesta" compact isEditingCrop={imageCrop.isOpen} onGifModalChange={setIsGifOpen}
      />
      <ImageCropperModal file={imageCrop.editingFile} isOpen={imageCrop.isOpen} aspectRatio="free" title="Recortar imagen de respuesta" allowAspectChange onCrop={imageCrop.confirmCrop} onClose={imageCrop.closeCropper} />
    </form>
  );
};
