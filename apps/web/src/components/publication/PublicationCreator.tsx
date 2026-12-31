import React, { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BarChart2, Plus } from 'lucide-react';
import { LIMITS, Publication } from '@oomfy/shared';
import { useAuthStore } from '../../stores/authStore.js';
import { ComposerDropOverlay } from '../common/ComposerDropOverlay.js';
import { ImageCropperModal } from '../common/ImageCropperModal.js';
import { ThreadDraftItemRow } from './ThreadDraftItemRow.js';
import { ThreadComposerFooter } from './ThreadComposerFooter.js';
import { useThreadDrafts } from '../../hooks/useThreadDrafts.js';
import { useActiveDraftMedia } from '../../hooks/useActiveDraftMedia.js';
import { useThreadImageCrop } from '../../hooks/useThreadImageCrop.js';
import { usePollComposer } from '../../hooks/usePollComposer.js';
import { buildThreadFormData, draftHasContent } from '../../utils/threadFormHelper.js';
import { submitSingleDraftPublication, submitThreadPublication } from '../../controllers/optimisticThreadHelpers.js';

interface Props {
  onCreated?: () => void;
  autoFocus?: boolean;
  quotedPublication?: Publication | null;
  onRemoveQuoted?: () => void;
}

export const PublicationCreator: React.FC<Props> = ({ onCreated, autoFocus = false, quotedPublication, onRemoveQuoted }) => {
  const queryClient = useQueryClient();
  const { isAuthenticated, user } = useAuthStore();
  const [isGifOpen, setIsGifOpen] = useState(false);
  const [isSubmittingThread, setIsSubmittingThread] = useState(false);
  const [showThreadErrors, setShowThreadErrors] = useState(false);
  const submittingRef = useRef(false);
  const maxLen = user?.role === 'admin' ? undefined : LIMITS.POST_CONTENT_MAX;

  const drafts = useThreadDrafts();
  const media = useActiveDraftMedia(drafts.activeDraft, drafts, maxLen);
  const editCrop = useThreadImageCrop(drafts.items, drafts.replaceFile, media.cropQueue.isCropping);
  const poll = usePollComposer();
  if (!isAuthenticated) return null;

  const first = drafts.items[0];
  const hasSingleContent = draftHasContent(first, Boolean(quotedPublication), poll.isEnabled);
  const emptyIndices = drafts.items
    .map((d, idx) => (draftHasContent(d, idx === 0 && Boolean(quotedPublication), idx === 0 && poll.isEnabled) ? -1 : idx))
    .filter((idx) => idx !== -1);

  const handleAddNext = (index: number) => {
    const newId = drafts.addDraftAfter(index);
    if (newId) { setShowThreadErrors(false); media.focusDraft(newId); }
  };

  const handleRemoveItem = (id: string) => {
    const targetId = drafts.removeDraft(id);
    if (targetId) media.focusDraft(targetId);
  };

  const resetAll = () => { editCrop.closeCropper(); drafts.reset(); poll.reset(); setShowThreadErrors(false); onRemoveQuoted?.(); onCreated?.(); };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || media.cropQueue.isCropping || editCrop.isOpen || isGifOpen) return;
    if (poll.isEnabled && !poll.isValid) { poll.markTouched(); return; }
    if (!drafts.isThreadMode) {
      if (!hasSingleContent) return;
      submittingRef.current = true;
      submitSingleDraftPublication(queryClient, first, user, quotedPublication, poll.toPayload(), drafts.idempotencyKey);
      resetAll();
      submittingRef.current = false;
      return;
    }
    if (emptyIndices.length > 0) {
      setShowThreadErrors(true);
      const target = drafts.items[emptyIndices[0]];
      if (target) { drafts.setActiveId(target.id); media.focusDraft(target.id); }
      return;
    }
    submittingRef.current = true;
    setIsSubmittingThread(true);
    try {
      await submitThreadPublication(queryClient, buildThreadFormData({ items: drafts.items, quotedPublication, poll: poll.toPayload() }), drafts.idempotencyKey);
      resetAll();
    } catch { /* keep drafts intact so user can retry with same Idempotency-Key */ }
    finally { submittingRef.current = false; setIsSubmittingThread(false); }
  };

  const pollBtn = (
    <button type="button" onClick={poll.toggle} aria-label="Encuesta" aria-pressed={poll.isEnabled} title="Encuesta"
      className={`p-1.5 transition-colors border ${poll.isEnabled ? 'text-brand-400 border-brand-500/50 bg-brand-500/10' : 'border-transparent hover:text-brand-400 hover:border-dark-border'}`}>
      <BarChart2 className="w-4 h-4" aria-hidden="true" />
    </button>
  );
  const addBtn = (
    <button type="button" onClick={() => handleAddNext(0)} aria-label="Añadir publicación al hilo" title="Añadir al hilo"
      className="min-w-7 min-h-7 p-1.5 border border-dark-border text-brand-400 hover:bg-brand-500/15 hover:border-brand-500 transition-colors flex items-center justify-center">
      <Plus className="w-4 h-4" aria-hidden="true" />
    </button>
  );

  const rows = drafts.items.map((item, index) => (
    <ThreadDraftItemRow key={item.id} item={item} index={index} total={drafts.items.length} isActive={item.id === drafts.activeId}
      isThreadMode={drafts.isThreadMode} user={user} maxLen={maxLen} autoFocus={autoFocus} invalid={showThreadErrors && emptyIndices.includes(index)}
      quotedPublication={index === 0 ? quotedPublication : null} onRemoveQuoted={onRemoveQuoted} poll={index === 0 ? poll : undefined}
      media={media} isSubmitting={isSubmittingThread} hasSingleContent={hasSingleContent} onSelect={() => drafts.setActiveId(item.id)}
      onChangeContent={(val) => { drafts.updateContent(item.id, val); if (showThreadErrors) setShowThreadErrors(false); }}
      onRemoveItem={() => handleRemoveItem(item.id)} onRemoveFile={(fi) => drafts.removeFile(item.id, fi)} onEditFile={(fi) => editCrop.openCropper(item.id, fi)} onRemoveGif={(gi) => drafts.removeGif(item.id, gi)}
      onChangeFileWarning={(fi, w) => drafts.setFileWarning(item.id, fi, w)} onChangeGifWarning={(gi, w) => drafts.setGifWarning(item.id, gi, w)}
      onGifModalChange={setIsGifOpen} isEditingCrop={editCrop.isOpen} extraActions={pollBtn} extraRightActions={addBtn} />
  ));

  return (
    <form onSubmit={handleSubmit} {...media.dragProps} className="relative p-3 sm:p-4 border-b border-dark-border bg-dark-bg font-mono">
      <ComposerDropOverlay isDragging={media.isDraggingMedia} remainingSlots={media.remainingSlots} maxTotal={media.maxTotal} />
      {drafts.isThreadMode ? <ol aria-label="Publicaciones del hilo">{rows}</ol> : rows}
      {drafts.isThreadMode && (
        <ThreadComposerFooter count={drafts.items.length} isSubmitting={isSubmittingThread}
          hasEmptyWarning={showThreadErrors && emptyIndices.length > 0} hasBlockedModal={isGifOpen || media.cropQueue.isCropping || editCrop.isOpen}
          onAddNext={() => handleAddNext(drafts.activeIndex)} />
      )}
      <ImageCropperModal file={editCrop.editingFile} isOpen={editCrop.isOpen} aspectRatio="free" title="Recortar imagen" allowAspectChange onCrop={editCrop.confirmCrop} onClose={editCrop.closeCropper} />
    </form>
  );
};
