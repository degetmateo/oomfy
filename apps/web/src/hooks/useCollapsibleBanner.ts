import { useCallback, useState } from 'react';
import { safeLocalGet, safeLocalRemove, safeLocalSet } from '../utils/safeStorage.js';

const STORAGE_PREFIX = 'oomfy_aside_banner_collapsed_v1:';

export function getCollapsibleBannerStorageKey(storageKey: string): string {
  return `${STORAGE_PREFIX}${storageKey}`;
}

export function useCollapsibleBanner(storageKey: string) {
  const fullKey = getCollapsibleBannerStorageKey(storageKey);
  const [isOpen, setIsOpen] = useState<boolean>(() => safeLocalGet(fullKey) !== '1');

  const toggle = useCallback(() => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        safeLocalRemove(fullKey);
      } else {
        safeLocalSet(fullKey, '1');
      }
      return next;
    });
  }, [fullKey]);

  return { isOpen, toggle };
}
