import { useCallback, useEffect, useState } from 'react';
import { isEditableImageFile } from './useChatImageCrop.js';
import { ThreadDraftItem } from '../utils/threadFormHelper.js';

interface CropTarget {
  draftId: string;
  index: number;
}

export function useThreadImageCrop(
  items: ThreadDraftItem[],
  replaceFile: (draftId: string, index: number, nextFile: File) => void,
  disabled = false
) {
  const [target, setTarget] = useState<CropTarget | null>(null);

  const editingFile = target
    ? items.find((d) => d.id === target.draftId)?.files[target.index] ?? null
    : null;

  useEffect(() => {
    if (target !== null && !editingFile) {
      setTarget(null);
    }
  }, [target, editingFile]);

  const openCropper = useCallback(
    (draftId: string, index: number) => {
      if (disabled) return;
      const file = items.find((d) => d.id === draftId)?.files[index];
      if (!file || !isEditableImageFile(file)) return;
      setTarget({ draftId, index });
    },
    [disabled, items]
  );

  const closeCropper = useCallback(() => {
    setTarget(null);
  }, []);

  const confirmCrop = useCallback(
    (croppedFile: File) => {
      if (target) {
        replaceFile(target.draftId, target.index, croppedFile);
      }
      setTarget(null);
    },
    [target, replaceFile]
  );

  return {
    editingFile,
    isOpen: editingFile !== null,
    openCropper,
    closeCropper,
    confirmCrop,
  };
}
