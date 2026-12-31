import React, { useState, useRef, useEffect, useCallback, useMemo, RefObject } from 'react';
import { MediaWarning } from '@oomfy/shared';
import { useImageCropQueue } from './useImageCropQueue.js';
import {
  extractImageFromHtml,
  extractMediaFromDataTransfer,
  hasDraggableMediaPayload,
  isMediaUrl,
  syncTextareaHeight,
} from '../utils/composerMediaHelper.js';
import {
  isDataTransferCompletelyEmpty,
  readMediaFromAsyncClipboard,
  sniffUnknownClipboardFiles,
} from '../utils/clipboardMediaHelper.js';

interface Options {
  allowCrop?: boolean;
  cropTitle?: string;
  maxGifs?: number;
  maxTotal?: number;
  maxLength?: number;
}

interface FileAttachmentEntry {
  file: File;
  warning: MediaWarning | null;
}

interface GifAttachmentEntry {
  url: string;
  warning: MediaWarning | null;
}

export function useComposerMedia(options: Options = {}) {
  const { allowCrop = true, cropTitle = 'Recortar imagen', maxGifs = 4, maxTotal = 4, maxLength } = options;
  const [fileEntries, setFileEntries] = useState<FileAttachmentEntry[]>([]);
  const [gifEntries, setGifEntries] = useState<GifAttachmentEntry[]>([]);
  const [isDraggingMedia, setIsDraggingMedia] = useState(false);
  const [dropFeedback, setDropFeedback] = useState<string | null>(null);
  const [textareaEl, setTextareaEl] = useState<HTMLTextAreaElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dragDepthRef = useRef(0);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHandledPasteAtRef = useRef(0);

  const files = useMemo(() => fileEntries.map((e) => e.file), [fileEntries]);
  const fileWarnings = useMemo(() => fileEntries.map((e) => e.warning), [fileEntries]);
  const gifs = useMemo(() => gifEntries.map((e) => e.url), [gifEntries]);
  const gifWarnings = useMemo(() => gifEntries.map((e) => e.warning), [gifEntries]);
  const countsRef = useRef({ files: 0, gifs: 0 });
  countsRef.current = { files: files.length, gifs: gifs.length };

  const setFiles = useCallback<React.Dispatch<React.SetStateAction<File[]>>>((updater) => {
    setFileEntries((prev) => {
      const prevFiles = prev.map((e) => e.file);
      const nextFiles = typeof updater === 'function' ? updater(prevFiles) : updater;
      return nextFiles.map((file, idx) => ({
        file,
        warning: prev[idx]?.file === file ? prev[idx].warning : null,
      }));
    });
  }, []);

  const setGifs = useCallback<React.Dispatch<React.SetStateAction<string[]>>>((updater) => {
    setGifEntries((prev) => {
      const prevGifs = prev.map((e) => e.url);
      const nextGifs = typeof updater === 'function' ? updater(prevGifs) : updater;
      return nextGifs.map((url, idx) => ({
        url,
        warning: prev[idx]?.url === url ? prev[idx].warning : null,
      }));
    });
  }, []);

  const cropQueue = useImageCropQueue((cropped) =>
    setFileEntries((prev) => [...prev, ...cropped.map((file) => ({ file, warning: null }))].slice(0, maxTotal))
  );

  const remainingSlots = Math.max(0, maxTotal - (files.length + gifs.length));

  const showDropFeedback = useCallback((msg: string | null) => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setDropFeedback(msg);
    if (msg) {
      feedbackTimerRef.current = setTimeout(() => {
        setDropFeedback(null);
        feedbackTimerRef.current = null;
      }, 4000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isDraggingMedia || typeof window === 'undefined') return;
    const resetDrag = () => {
      dragDepthRef.current = 0;
      setIsDraggingMedia(false);
    };
    window.addEventListener('dragend', resetDrag);
    return () => window.removeEventListener('dragend', resetDrag);
  }, [isDraggingMedia]);

  const attachTextareaRef = useCallback((el: HTMLTextAreaElement | null) => {
    textareaRef.current = el;
    setTextareaEl(el);
  }, []);

  const attachFiles = useCallback((incoming: File[], skipCrop = false) => {
    const remaining = Math.max(0, maxTotal - (countsRef.current.files + countsRef.current.gifs));
    if (remaining <= 0 || incoming.length === 0) return;
    const picked = incoming.slice(0, remaining);
    if (!allowCrop || skipCrop) {
      setFileEntries((p) => [...p, ...picked.map((file) => ({ file, warning: null }))].slice(0, maxTotal));
      return;
    }
    const gifFiles = picked.filter((f) => f.type === 'image/gif' || /\.gif$/i.test(f.name));
    const nonGifs = picked.filter((f) => f.type !== 'image/gif' && !/\.gif$/i.test(f.name));
    if (gifFiles.length > 0) {
      setFileEntries((p) => [...p, ...gifFiles.map((file) => ({ file, warning: null }))].slice(0, maxTotal));
    }
    if (nonGifs.length > 0) {
      cropQueue.startCropping(nonGifs, { title: cropTitle, aspectRatio: 'free', allowAspectChange: true });
    }
  }, [allowCrop, cropQueue, cropTitle, maxTotal]);

  const attachGifUrl = useCallback((url: string) => {
    if (!url || countsRef.current.files + countsRef.current.gifs >= maxTotal) return;
    setGifEntries((prev) =>
      maxGifs === 1
        ? [{ url, warning: null }]
        : prev.some((e) => e.url === url) || prev.length >= maxGifs
          ? prev
          : [...prev, { url, warning: null }]
    );
  }, [maxGifs, maxTotal]);

  const pasteFromClipboard = useCallback(async (opts?: { silentWhenEmpty?: boolean }): Promise<boolean> => {
    const res = await readMediaFromAsyncClipboard(extractImageFromHtml, isMediaUrl);
    const liveRemaining = Math.max(0, maxTotal - (countsRef.current.files + countsRef.current.gifs));
    if (res.files.length > 0) {
      if (liveRemaining <= 0) {
        showDropFeedback(`Has alcanzado el límite de ${maxTotal} archivos adjuntos.`);
        return false;
      }
      attachFiles(res.files, true);
      showDropFeedback(res.files.length > liveRemaining
        ? `Solo se adjuntaron ${liveRemaining} de ${res.files.length} por el límite de ${maxTotal}.`
        : null);
      return true;
    }
    if (res.url) {
      if (liveRemaining <= 0) {
        showDropFeedback(`Has alcanzado el límite de ${maxTotal} archivos adjuntos.`);
        return false;
      }
      if (maxGifs > 1 && countsRef.current.gifs >= maxGifs) {
        showDropFeedback(`Has alcanzado el límite de ${maxGifs} GIFs.`);
        return false;
      }
      attachGifUrl(res.url);
      showDropFeedback(null);
      return true;
    }
    if (!opts?.silentWhenEmpty) {
      showDropFeedback(res.permissionDenied
        ? 'Permite el acceso al portapapeles para pegar imágenes.'
        : 'No hay ninguna imagen o GIF en el portapapeles.');
    }
    return false;
  }, [attachFiles, attachGifUrl, maxGifs, maxTotal, showDropFeedback]);

  const handleDataTransfer = (
    dt: DataTransfer | null | undefined,
    preventDefault: () => void,
    opts?: { stopPropagation?: () => void; reportFeedback?: boolean }
  ): boolean => {
    const { files: dtFiles, unknownFiles, url, rejectedCount } = extractMediaFromDataTransfer(dt);
    const liveRemaining = Math.max(0, maxTotal - (countsRef.current.files + countsRef.current.gifs));
    if (dtFiles.length > 0 || unknownFiles.length > 0) {
      preventDefault();
      opts?.stopPropagation?.();
      if (liveRemaining <= 0) {
        if (opts?.reportFeedback) showDropFeedback(`Has alcanzado el límite de ${maxTotal} archivos adjuntos.`);
        return true;
      }
      if (dtFiles.length > 0) attachFiles(dtFiles, true);
      if (unknownFiles.length > 0) {
        void sniffUnknownClipboardFiles(unknownFiles).then(({ valid, rejectedCount: sniffRejected }) => {
          const cap = Math.max(0, maxTotal - (countsRef.current.files + countsRef.current.gifs));
          if (valid.length > 0 && cap > 0) attachFiles(valid, true);
          if (opts?.reportFeedback) {
            if (valid.length > 0 && cap <= 0) showDropFeedback(`Has alcanzado el límite de ${maxTotal} archivos adjuntos.`);
            else if (valid.length > cap) showDropFeedback(`Solo se adjuntaron ${cap} de ${valid.length} por el límite de ${maxTotal}.`);
            else if (sniffRejected > 0 && valid.length === 0) showDropFeedback('Solo se permiten imágenes y GIFs (PNG, JPG, WEBP o GIF).');
            else if (sniffRejected > 0) showDropFeedback('Algunos archivos no son imágenes/GIFs válidos y se omitieron.');
            else showDropFeedback(null);
          }
        });
      }
      if (opts?.reportFeedback && dtFiles.length > 0) {
        if (rejectedCount > 0 && dtFiles.length > liveRemaining) {
          showDropFeedback('Algunos archivos se omitieron por formato no compatible o por el límite máximo.');
        } else if (rejectedCount > 0) {
          showDropFeedback('Algunos archivos no son imágenes/GIFs válidos y se omitieron.');
        } else if (dtFiles.length > liveRemaining) {
          showDropFeedback(`Solo se adjuntaron ${liveRemaining} de ${dtFiles.length} por el límite de ${maxTotal}.`);
        } else {
          showDropFeedback(null);
        }
      }
      return true;
    }
    if (url) {
      preventDefault();
      opts?.stopPropagation?.();
      if (liveRemaining <= 0) {
        if (opts?.reportFeedback) showDropFeedback(`Has alcanzado el límite de ${maxTotal} archivos adjuntos.`);
        return true;
      }
      if (maxGifs > 1 && countsRef.current.gifs >= maxGifs) {
        if (opts?.reportFeedback) showDropFeedback(`Has alcanzado el límite de ${maxGifs} GIFs.`);
        return true;
      }
      attachGifUrl(url);
      if (opts?.reportFeedback) showDropFeedback(null);
      return true;
    }
    if (rejectedCount > 0) {
      preventDefault();
      opts?.stopPropagation?.();
      if (opts?.reportFeedback) showDropFeedback('Solo se permiten imágenes y GIFs (PNG, JPG, WEBP o GIF).');
      return true;
    }
    return false;
  };

  const transferHandlerRef = useRef(handleDataTransfer);
  transferHandlerRef.current = handleDataTransfer;
  const pasteClipboardRef = useRef(pasteFromClipboard);
  pasteClipboardRef.current = pasteFromClipboard;

  useEffect(() => {
    if (!textareaEl) return;
    syncTextareaHeight(textareaEl);
    const onInput = () => syncTextareaHeight(textareaEl);
    const onNativeBeforeInput = (e: Event) => {
      if (Date.now() - lastHandledPasteAtRef.current < 80) return;
      const inputEv = e as InputEvent;
      if (inputEv.dataTransfer) {
        const handled = transferHandlerRef.current(inputEv.dataTransfer, () => e.preventDefault(), { reportFeedback: true });
        if (handled) lastHandledPasteAtRef.current = Date.now();
        return;
      }
      if (inputEv.inputType === 'insertFromPaste' && !inputEv.data) {
        lastHandledPasteAtRef.current = Date.now();
        void pasteClipboardRef.current({ silentWhenEmpty: true });
      }
    };
    textareaEl.addEventListener('input', onInput);
    textareaEl.addEventListener('beforeinput', onNativeBeforeInput);
    return () => {
      textareaEl.removeEventListener('input', onInput);
      textareaEl.removeEventListener('beforeinput', onNativeBeforeInput);
    };
  }, [textareaEl]);

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const handled = handleDataTransfer(e.clipboardData, () => e.preventDefault(), { reportFeedback: true });
    if (handled) {
      lastHandledPasteAtRef.current = Date.now();
      return;
    }
    if (isDataTransferCompletelyEmpty(e.clipboardData)) {
      lastHandledPasteAtRef.current = Date.now();
      void pasteFromClipboard({ silentWhenEmpty: true });
    }
  };

  const dragProps: Pick<React.HTMLAttributes<HTMLElement>, 'onDragEnter' | 'onDragOver' | 'onDragLeave' | 'onDrop'> = {
    onDragEnter: (e) => {
      if (!hasDraggableMediaPayload(e.dataTransfer)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingMedia(true);
    },
    onDragOver: (e) => {
      if (!hasDraggableMediaPayload(e.dataTransfer)) return;
      e.preventDefault();
      try {
        e.dataTransfer.dropEffect = remainingSlots > 0 ? 'copy' : 'none';
      } catch { /* ignore read-only dataTransfer in synthetic events */ }
      setIsDraggingMedia(true);
    },
    onDragLeave: (e) => {
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      const related = e.relatedTarget as Node | null;
      if (dragDepthRef.current === 0 || (related && !e.currentTarget.contains(related))) {
        dragDepthRef.current = 0;
        setIsDraggingMedia(false);
      }
    },
    onDrop: (e) => {
      dragDepthRef.current = 0;
      setIsDraggingMedia(false);
      handleDataTransfer(e.dataTransfer, () => e.preventDefault(), {
        stopPropagation: () => e.stopPropagation(),
        reportFeedback: true,
      });
    },
  };

  const insertEmoji = (emoji: string, value: string, setValue: (v: string) => void, elRef: RefObject<HTMLTextAreaElement | null> = textareaRef) => {
    const el = elRef.current;
    const [start, end] = [el?.selectionStart ?? value.length, el?.selectionEnd ?? value.length];
    const next = value.slice(0, start) + emoji + value.slice(end);
    if (maxLength && next.length > maxLength) return;
    setValue(next);
    setTimeout(() => { if (el) { el.focus(); el.setSelectionRange(start + emoji.length, start + emoji.length); } }, 0);
  };

  const setFileWarning = useCallback((index: number, warning: MediaWarning | null) => {
    setFileEntries((prev) => prev.map((entry, idx) => (idx === index ? { ...entry, warning } : entry)));
  }, []);

  const replaceFile = useCallback((index: number, nextFile: File) => {
    setFileEntries((prev) => prev.map((entry, idx) => (idx === index ? { ...entry, file: nextFile } : entry)));
  }, []);

  const setGifWarning = useCallback((index: number, warning: MediaWarning | null) => {
    setGifEntries((prev) => prev.map((entry, idx) => (idx === index ? { ...entry, warning } : entry)));
  }, []);

  return {
    files,
    fileWarnings,
    setFiles,
    replaceFile,
    setFileWarning,
    gifs,
    gifWarnings,
    setGifs,
    setGifWarning,
    textareaRef,
    textareaEl,
    attachTextareaRef,
    cropQueue,
    attachFiles,
    attachGifUrl,
    isDraggingMedia,
    dropFeedback,
    remainingSlots,
    maxTotal,
    dragProps,
    removeFile: (i: number) => setFileEntries((p) => p.filter((_, idx) => idx !== i)),
    removeGif: (i: number) => setGifEntries((p) => p.filter((_, idx) => idx !== i)),
    handlePaste,
    pasteFromClipboard,
    insertEmoji,
    clearMedia: () => {
      setFileEntries([]);
      setGifEntries([]);
      showDropFeedback(null);
      if (textareaRef.current) { textareaRef.current.value = ''; syncTextareaHeight(textareaRef.current); }
    },
  };
}
