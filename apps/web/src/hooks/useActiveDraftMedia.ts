import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS, MediaWarning } from '@oomfy/shared';
import { useImageCropQueue } from './useImageCropQueue.js';
import { hasDraggableMediaPayload, syncTextareaHeight } from '../utils/composerMediaHelper.js';
import { resolveTransferAction } from '../utils/threadMediaTransfer.js';
import { ThreadDraftItem } from '../utils/threadFormHelper.js';

interface DraftMediaActions {
  addFiles: (id: string, files: File[]) => void; removeFile: (id: string, index: number) => void;
  setFileWarning: (id: string, index: number, w: MediaWarning | null) => void; addGif: (id: string, url: string) => void;
  removeGif: (id: string, index: number) => void; setGifWarning: (id: string, index: number, w: MediaWarning | null) => void;
}

export function useActiveDraftMedia(activeDraft: ThreadDraftItem, actions: DraftMediaActions, maxLength?: number) {
  const [isDraggingMedia, setIsDraggingMedia] = useState(false);
  const [dropFeedback, setDropFeedback] = useState<string | null>(null);
  const [textareaEl, setTextareaEl] = useState<HTMLTextAreaElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const textareaMapRef = useRef<Map<string, HTMLTextAreaElement>>(new Map());
  const activeIdRef = useRef(activeDraft.id);
  const cropTargetIdRef = useRef(activeDraft.id);
  const dragDepthRef = useRef(0);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  activeIdRef.current = activeDraft.id;

  const maxTotal = LIMITS.POST_IMAGES_MAX;
  const remainingSlots = Math.max(0, maxTotal - (activeDraft.files.length + activeDraft.gifs.length));
  const cropQueue = useImageCropQueue((cropped) => actions.addFiles(cropTargetIdRef.current, cropped));

  const showDropFeedback = useCallback((msg: string | null) => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setDropFeedback(msg);
    feedbackTimerRef.current = msg ? setTimeout(() => setDropFeedback(null), 4000) : null;
  }, []);

  useEffect(() => () => { if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current); }, []);
  useEffect(() => { const el = textareaMapRef.current.get(activeDraft.id) || null; textareaRef.current = el; setTextareaEl(el); }, [activeDraft.id]);
  const registerTextarea = useCallback((id: string, el: HTMLTextAreaElement | null) => {
    if (el) textareaMapRef.current.set(id, el); else textareaMapRef.current.delete(id);
    if (id === activeIdRef.current) { textareaRef.current = el; setTextareaEl(el); }
    if (el) syncTextareaHeight(el);
  }, []);
  const focusDraft = useCallback((id: string) => { setTimeout(() => { textareaMapRef.current.get(id)?.focus(); }, 0); }, []);

  const attachFilesFor = useCallback((targetId: string, incoming: File[], skipCrop = false) => {
    const cap = targetId === activeDraft.id ? remainingSlots : maxTotal;
    if (cap <= 0 || incoming.length === 0) return;
    const picked = incoming.slice(0, cap);
    const gifs = picked.filter((f) => f.type === 'image/gif' || /\.gif$/i.test(f.name));
    const nonGifs = picked.filter((f) => f.type !== 'image/gif' && !/\.gif$/i.test(f.name));
    if (gifs.length > 0) actions.addFiles(targetId, gifs);
    if (nonGifs.length > 0) {
      if (!skipCrop) { cropTargetIdRef.current = targetId; cropQueue.startCropping(nonGifs, { title: 'Recortar imagen', aspectRatio: 'free', allowAspectChange: true }); }
      else actions.addFiles(targetId, nonGifs);
    }
  }, [activeDraft.id, remainingSlots, maxTotal, actions, cropQueue]);

  const handleTransfer = useCallback((dt: DataTransfer | null | undefined, preventDefault: () => void, opts?: { stopPropagation?: () => void; reportFeedback?: boolean }) => {
    resolveTransferAction(dt, remainingSlots, activeDraft.gifs.length, {
      onFiles: (files) => attachFilesFor(activeDraft.id, files, true),
      onGifUrl: (url) => actions.addGif(activeDraft.id, url),
      onFeedback: showDropFeedback,
      preventDefault,
      ...opts,
    });
  }, [remainingSlots, activeDraft.id, activeDraft.gifs.length, attachFilesFor, actions, showDropFeedback]);

  const transferRef = useRef(handleTransfer);
  transferRef.current = handleTransfer;
  useEffect(() => {
    if (!textareaEl) return;
    syncTextareaHeight(textareaEl);
    const onInput = () => syncTextareaHeight(textareaEl);
    const onBeforeInput = (e: Event) => { const dt = (e as InputEvent).dataTransfer; if (dt) transferRef.current(dt, () => e.preventDefault()); };
    textareaEl.addEventListener('input', onInput);
    textareaEl.addEventListener('beforeinput', onBeforeInput);
    return () => { textareaEl.removeEventListener('input', onInput); textareaEl.removeEventListener('beforeinput', onBeforeInput); };
  }, [textareaEl]);

  const dragProps: Pick<React.HTMLAttributes<HTMLElement>, 'onDragEnter' | 'onDragOver' | 'onDragLeave' | 'onDrop'> = {
    onDragEnter: (e) => { if (!hasDraggableMediaPayload(e.dataTransfer)) return; e.preventDefault(); dragDepthRef.current += 1; setIsDraggingMedia(true); },
    onDragOver: (e) => { if (!hasDraggableMediaPayload(e.dataTransfer)) return; e.preventDefault(); try { e.dataTransfer.dropEffect = remainingSlots > 0 ? 'copy' : 'none'; } catch {} setIsDraggingMedia(true); },
    onDragLeave: (e) => { dragDepthRef.current = Math.max(0, dragDepthRef.current - 1); const rel = e.relatedTarget as Node | null; if (dragDepthRef.current === 0 || (rel && !e.currentTarget.contains(rel))) { dragDepthRef.current = 0; setIsDraggingMedia(false); } },
    onDrop: (e) => { dragDepthRef.current = 0; setIsDraggingMedia(false); handleTransfer(e.dataTransfer, () => e.preventDefault(), { stopPropagation: () => e.stopPropagation(), reportFeedback: true }); },
  };

  const insertEmoji = (emoji: string, value: string, setValue: (v: string) => void) => {
    const el = textareaRef.current;
    const [start, end] = [el?.selectionStart ?? value.length, el?.selectionEnd ?? value.length];
    const next = value.slice(0, start) + emoji + value.slice(end);
    if (maxLength && next.length > maxLength) return;
    setValue(next);
    setTimeout(() => { if (el) { el.focus(); el.setSelectionRange(start + emoji.length, start + emoji.length); } }, 0);
  };

  return {
    files: activeDraft.files, fileWarnings: activeDraft.fileWarnings, gifs: activeDraft.gifs, gifWarnings: activeDraft.gifWarnings,
    textareaRef, textareaEl, attachTextareaRef: (el: HTMLTextAreaElement | null) => registerTextarea(activeDraft.id, el),
    registerTextarea, focusDraft, cropQueue, isDraggingMedia, dropFeedback, remainingSlots, maxTotal, dragProps, insertEmoji,
    attachFiles: (incoming: File[], skipCrop = false) => attachFilesFor(activeDraft.id, incoming, skipCrop),
    attachGifUrl: (url: string) => actions.addGif(activeDraft.id, url),
    handlePaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => handleTransfer(e.clipboardData, () => e.preventDefault()),
    removeFile: (i: number) => actions.removeFile(activeDraft.id, i),
    removeGif: (i: number) => actions.removeGif(activeDraft.id, i),
    setFileWarning: (i: number, w: MediaWarning | null) => actions.setFileWarning(activeDraft.id, i, w),
    setGifWarning: (i: number, w: MediaWarning | null) => actions.setGifWarning(activeDraft.id, i, w),
  };
}
