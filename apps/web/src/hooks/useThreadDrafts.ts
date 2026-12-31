import { useCallback, useRef, useState } from 'react';
import { LIMITS, MediaWarning } from '@oomfy/shared';
import { createEmptyDraft, generateThreadIdempotencyKey, ThreadDraftItem } from '../utils/threadFormHelper.js';

export function useThreadDrafts() {
  const [items, setItems] = useState<ThreadDraftItem[]>(() => [createEmptyDraft()]);
  const [activeId, setActiveId] = useState<string>(() => items[0].id);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateThreadIdempotencyKey());
  const rootIdRef = useRef(items[0].id);
  rootIdRef.current = items[0]?.id || rootIdRef.current;

  const mutateItems = useCallback((updater: (prev: ThreadDraftItem[]) => ThreadDraftItem[]) => {
    setItems((prev) => updater(prev));
    setIdempotencyKey(generateThreadIdempotencyKey());
  }, []);

  const addDraftAfter = useCallback((index: number): string | null => {
    if (items.length >= LIMITS.THREAD_POSTS_MAX) return null;
    const nextDraft = createEmptyDraft();
    mutateItems((prev) => {
      if (prev.length >= LIMITS.THREAD_POSTS_MAX) return prev;
      const copy = [...prev];
      copy.splice(index + 1, 0, nextDraft);
      return copy;
    });
    setActiveId(nextDraft.id);
    return nextDraft.id;
  }, [items.length, mutateItems]);

  const removeDraft = useCallback((id: string): string | null => {
    if (items.length <= 1) return null;
    const idx = items.findIndex((d) => d.id === id);
    if (idx === -1) return null;
    const target = items[Math.max(0, idx - 1)]?.id === id ? items[idx + 1]?.id : items[Math.max(0, idx - 1)]?.id;
    mutateItems((prev) => (prev.length <= 1 ? prev : prev.filter((d) => d.id !== id)));
    if (target) setActiveId(target);
    return target || null;
  }, [items, mutateItems]);

  const patchItem = useCallback((id: string, fn: (item: ThreadDraftItem) => ThreadDraftItem) => {
    mutateItems((prev) => prev.map((d) => (d.id === id ? fn(d) : d)));
  }, [mutateItems]);

  const updateContent = useCallback((id: string, content: string) => {
    patchItem(id, (d) => ({ ...d, content }));
  }, [patchItem]);

  const addFiles = useCallback((id: string, incoming: File[]) => {
    if (incoming.length === 0) return;
    patchItem(id, (d) => {
      const cap = Math.max(0, LIMITS.POST_IMAGES_MAX - d.gifs.length);
      const nextFiles = [...d.files, ...incoming].slice(0, cap);
      const nextWarnings = [...d.fileWarnings, ...incoming.map(() => null)].slice(0, nextFiles.length);
      return { ...d, files: nextFiles, fileWarnings: nextWarnings };
    });
  }, [patchItem]);

  const removeFile = useCallback((id: string, index: number) => {
    patchItem(id, (d) => ({
      ...d,
      files: d.files.filter((_, i) => i !== index),
      fileWarnings: d.fileWarnings.filter((_, i) => i !== index),
    }));
  }, [patchItem]);

  const replaceFile = useCallback((id: string, index: number, nextFile: File) => {
    patchItem(id, (d) => ({
      ...d,
      files: d.files.map((f, i) => (i === index ? nextFile : f)),
    }));
  }, [patchItem]);

  const setFileWarning = useCallback((id: string, index: number, warning: MediaWarning | null) => {
    patchItem(id, (d) => ({ ...d, fileWarnings: d.fileWarnings.map((w, i) => (i === index ? warning : w)) }));
  }, [patchItem]);

  const addGif = useCallback((id: string, url: string) => {
    if (!url) return;
    patchItem(id, (d) => {
      if (d.files.length + d.gifs.length >= LIMITS.POST_IMAGES_MAX || d.gifs.includes(url)) return d;
      return { ...d, gifs: [...d.gifs, url], gifWarnings: [...d.gifWarnings, null] };
    });
  }, [patchItem]);

  const removeGif = useCallback((id: string, index: number) => {
    patchItem(id, (d) => ({
      ...d,
      gifs: d.gifs.filter((_, i) => i !== index),
      gifWarnings: d.gifWarnings.filter((_, i) => i !== index),
    }));
  }, [patchItem]);

  const setGifWarning = useCallback((id: string, index: number, warning: MediaWarning | null) => {
    patchItem(id, (d) => ({ ...d, gifWarnings: d.gifWarnings.map((w, i) => (i === index ? warning : w)) }));
  }, [patchItem]);

  const reset = useCallback(() => {
    const keepId = rootIdRef.current;
    setItems([{ id: keepId, content: '', files: [], fileWarnings: [], gifs: [], gifWarnings: [] }]);
    setActiveId(keepId);
    setIdempotencyKey(generateThreadIdempotencyKey());
  }, []);

  const activeIndex = Math.max(0, items.findIndex((d) => d.id === activeId));
  const activeDraft = items[activeIndex] || items[0];

  return {
    items, activeId: activeDraft.id, activeIndex, activeDraft, isThreadMode: items.length > 1,
    idempotencyKey, rotateIdempotencyKey: () => setIdempotencyKey(generateThreadIdempotencyKey()),
    setActiveId, addDraftAfter, removeDraft, updateContent,
    addFiles, removeFile, replaceFile, setFileWarning, addGif, removeGif, setGifWarning, reset,
  };
}
