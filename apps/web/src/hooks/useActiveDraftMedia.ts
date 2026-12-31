import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS, MediaWarning } from '@oomfy/shared';
import { useImageCropQueue } from './useImageCropQueue.js';
import { extractImageFromHtml, hasDraggableMediaPayload, isMediaUrl, syncTextareaHeight } from '../utils/composerMediaHelper.js';
import { isDataTransferCompletelyEmpty, readMediaFromAsyncClipboard, sniffUnknownClipboardFiles } from '../utils/clipboardMediaHelper.js';
import { resolveTransferAction } from '../utils/threadMediaTransfer.js';
import { ThreadDraftItem } from '../utils/threadFormHelper.js';

interface DraftMediaActions {
  items?: ThreadDraftItem[];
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
  const activeDraftRef = useRef(activeDraft);
  const itemsRef = useRef(actions.items);
  const cropTargetIdRef = useRef(activeDraft.id);
  const dragDepthRef = useRef(0);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHandledPasteAtRef = useRef(0);
  activeIdRef.current = activeDraft.id;
  activeDraftRef.current = activeDraft;
  itemsRef.current = actions.items;

  const maxTotal = LIMITS.POST_IMAGES_MAX;
  const remainingSlots = Math.max(0, maxTotal - (activeDraft.files.length + activeDraft.gifs.length));
  const cropQueue = useImageCropQueue((cropped) => actions.addFiles(cropTargetIdRef.current, cropped));

  const getDraftCounts = useCallback((targetId: string) => {
    const found = itemsRef.current?.find((d) => d.id === targetId);
    const d = found || (targetId === activeDraftRef.current.id ? activeDraftRef.current : null);
    const files = d ? d.files.length : 0;
    const gifs = d ? d.gifs.length : 0;
    return { files, gifs, remaining: Math.max(0, maxTotal - (files + gifs)) };
  }, [maxTotal]);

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
    const cap = getDraftCounts(targetId).remaining;
    if (cap <= 0 || incoming.length === 0) return;
    const picked = incoming.slice(0, cap);
    if (skipCrop) {
      actions.addFiles(targetId, picked);
      return;
    }
    const gifs = picked.filter((f) => f.type === 'image/gif' || /\.gif$/i.test(f.name));
    const nonGifs = picked.filter((f) => f.type !== 'image/gif' && !/\.gif$/i.test(f.name));
    if (gifs.length > 0) actions.addFiles(targetId, gifs);
    if (nonGifs.length > 0) {
      cropTargetIdRef.current = targetId;
      cropQueue.startCropping(nonGifs, { title: 'Recortar imagen', aspectRatio: 'free', allowAspectChange: true });
    }
  }, [getDraftCounts, actions, cropQueue]);

  const pasteFromClipboardFor = useCallback(async (targetId: string, opts?: { silentWhenEmpty?: boolean }): Promise<boolean> => {
    const res = await readMediaFromAsyncClipboard(extractImageFromHtml, isMediaUrl);
    const { gifs, remaining } = getDraftCounts(targetId);
    if (res.files.length > 0) {
      if (remaining <= 0) { showDropFeedback(`Has alcanzado el límite de ${maxTotal} archivos adjuntos.`); return false; }
      attachFilesFor(targetId, res.files, true);
      showDropFeedback(res.files.length > remaining ? `Solo se adjuntaron ${remaining} de ${res.files.length} por el límite de ${maxTotal}.` : null);
      return true;
    }
    if (res.url) {
      if (remaining <= 0) { showDropFeedback(`Has alcanzado el límite de ${maxTotal} archivos adjuntos.`); return false; }
      if (gifs >= maxTotal) { showDropFeedback(`Has alcanzado el límite de ${maxTotal} GIFs.`); return false; }
      actions.addGif(targetId, res.url);
      showDropFeedback(null);
      return true;
    }
    if (!opts?.silentWhenEmpty) {
      showDropFeedback(res.permissionDenied ? 'Permite el acceso al portapapeles para pegar imágenes.' : 'No hay ninguna imagen o GIF en el portapapeles.');
    }
    return false;
  }, [getDraftCounts, maxTotal, attachFilesFor, actions, showDropFeedback]);

  const handleTransferFor = useCallback((targetId: string, dt: DataTransfer | null | undefined, preventDefault: () => void, opts?: { stopPropagation?: () => void; reportFeedback?: boolean }): boolean => {
    const { gifs, remaining } = getDraftCounts(targetId);
    return resolveTransferAction(dt, remaining, gifs, {
      onFiles: (files) => attachFilesFor(targetId, files, true),
      onUnknownFiles: (unknownFiles) => {
        void sniffUnknownClipboardFiles(unknownFiles).then(({ valid, rejectedCount }) => {
          const cap = getDraftCounts(targetId).remaining;
          if (valid.length > 0 && cap > 0) attachFilesFor(targetId, valid, true);
          if (opts?.reportFeedback) {
            if (valid.length > 0 && cap <= 0) showDropFeedback(`Has alcanzado el límite de ${maxTotal} archivos adjuntos.`);
            else if (valid.length > cap) showDropFeedback(`Solo se adjuntaron ${cap} de ${valid.length} por el límite de ${maxTotal}.`);
            else if (rejectedCount > 0 && valid.length === 0) showDropFeedback('Solo se permiten imágenes y GIFs (PNG, JPG, WEBP o GIF).');
            else if (rejectedCount > 0) showDropFeedback('Algunos archivos no son imágenes/GIFs válidos y se omitieron.');
            else showDropFeedback(null);
          }
        });
      },
      onGifUrl: (url) => actions.addGif(targetId, url),
      onFeedback: showDropFeedback,
      preventDefault,
      ...opts,
    });
  }, [getDraftCounts, maxTotal, attachFilesFor, actions, showDropFeedback]);

  const handlePasteFor = useCallback((targetId: string, e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const handled = handleTransferFor(targetId, e.clipboardData, () => e.preventDefault(), { reportFeedback: true });
    if (handled) { lastHandledPasteAtRef.current = Date.now(); return; }
    if (isDataTransferCompletelyEmpty(e.clipboardData)) {
      lastHandledPasteAtRef.current = Date.now();
      void pasteFromClipboardFor(targetId, { silentWhenEmpty: true });
    }
  }, [handleTransferFor, pasteFromClipboardFor]);

  const transferRef = useRef(handleTransferFor);
  transferRef.current = handleTransferFor;
  const pasteClipRef = useRef(pasteFromClipboardFor);
  pasteClipRef.current = pasteFromClipboardFor;
  useEffect(() => {
    if (!textareaEl) return;
    syncTextareaHeight(textareaEl);
    const onInput = () => syncTextareaHeight(textareaEl);
    const onBeforeInput = (e: Event) => {
      if (Date.now() - lastHandledPasteAtRef.current < 80) return;
      const inputEv = e as InputEvent;
      if (inputEv.dataTransfer) {
        if (transferRef.current(activeIdRef.current, inputEv.dataTransfer, () => e.preventDefault(), { reportFeedback: true })) {
          lastHandledPasteAtRef.current = Date.now();
        }
        return;
      }
      if (inputEv.inputType === 'insertFromPaste' && !inputEv.data) {
        lastHandledPasteAtRef.current = Date.now();
        void pasteClipRef.current(activeIdRef.current, { silentWhenEmpty: true });
      }
    };
    textareaEl.addEventListener('input', onInput);
    textareaEl.addEventListener('beforeinput', onBeforeInput);
    return () => { textareaEl.removeEventListener('input', onInput); textareaEl.removeEventListener('beforeinput', onBeforeInput); };
  }, [textareaEl]);

  const dragProps: Pick<React.HTMLAttributes<HTMLElement>, 'onDragEnter' | 'onDragOver' | 'onDragLeave' | 'onDrop'> = {
    onDragEnter: (e) => { if (!hasDraggableMediaPayload(e.dataTransfer)) return; e.preventDefault(); dragDepthRef.current += 1; setIsDraggingMedia(true); },
    onDragOver: (e) => { if (!hasDraggableMediaPayload(e.dataTransfer)) return; e.preventDefault(); try { e.dataTransfer.dropEffect = remainingSlots > 0 ? 'copy' : 'none'; } catch {} setIsDraggingMedia(true); },
    onDragLeave: (e) => { dragDepthRef.current = Math.max(0, dragDepthRef.current - 1); const rel = e.relatedTarget as Node | null; if (dragDepthRef.current === 0 || (rel && !e.currentTarget.contains(rel))) { dragDepthRef.current = 0; setIsDraggingMedia(false); } },
    onDrop: (e) => { dragDepthRef.current = 0; setIsDraggingMedia(false); handleTransferFor(activeIdRef.current, e.dataTransfer, () => e.preventDefault(), { stopPropagation: () => e.stopPropagation(), reportFeedback: true }); },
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
    handlePaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => handlePasteFor(activeIdRef.current, e),
    handlePasteFor,
    pasteFromClipboard: (opts?: { silentWhenEmpty?: boolean }) => pasteFromClipboardFor(activeIdRef.current, opts),
    removeFile: (i: number) => actions.removeFile(activeDraft.id, i),
    removeGif: (i: number) => actions.removeGif(activeDraft.id, i),
    setFileWarning: (i: number, w: MediaWarning | null) => actions.setFileWarning(activeDraft.id, i, w),
    setGifWarning: (i: number, w: MediaWarning | null) => actions.setGifWarning(activeDraft.id, i, w),
  };
}
