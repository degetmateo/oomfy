import { useCallback, useEffect, useState } from 'react';

export function isEditableImageFile(file: File): boolean {
  return file.type !== 'image/gif' && !/\.gif$/i.test(file.name);
}

export function useChatImageCrop(
  files: File[],
  replaceFile: (index: number, nextFile: File) => void
) {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  useEffect(() => {
    if (editingIndex !== null && !files[editingIndex]) {
      setEditingIndex(null);
    }
  }, [editingIndex, files]);

  const openCropper = useCallback(
    (index: number) => {
      const target = files[index];
      if (!target || !isEditableImageFile(target)) return;
      setEditingIndex(index);
    },
    [files]
  );

  const closeCropper = useCallback(() => {
    setEditingIndex(null);
  }, []);

  const confirmCrop = useCallback(
    (croppedFile: File) => {
      if (editingIndex !== null) {
        replaceFile(editingIndex, croppedFile);
      }
      setEditingIndex(null);
    },
    [editingIndex, replaceFile]
  );

  const editingFile = editingIndex !== null ? files[editingIndex] ?? null : null;

  return {
    editingFile,
    isOpen: editingFile !== null,
    openCropper,
    closeCropper,
    confirmCrop,
  };
}
