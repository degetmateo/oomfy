import { useEffect, useState } from 'react';
import { LegalDocKey, LegalDocument, LegalSection } from '@oomfy/shared';
import { ApiClient } from '../services/api.js';

export interface StaticLegalFallback {
  title: string;
  updatedAt: string;
  description: string;
  sections: LegalSection[];
}

const docCache = new Map<LegalDocKey, LegalDocument>();

export function invalidateLegalDocCache(key?: LegalDocKey): void {
  if (key) docCache.delete(key);
  else docCache.clear();
}

export function useLegalDocument(key: LegalDocKey, fallback: StaticLegalFallback): StaticLegalFallback {
  const cached = docCache.get(key);
  const [doc, setDoc] = useState<StaticLegalFallback>(() =>
    cached
      ? {
          title: cached.title,
          updatedAt: cached.updated_at_label,
          description: cached.description,
          sections: cached.sections,
        }
      : fallback
  );

  useEffect(() => {
    let active = true;
    const hit = docCache.get(key);
    if (hit) {
      setDoc({
        title: hit.title,
        updatedAt: hit.updated_at_label,
        description: hit.description,
        sections: hit.sections,
      });
    }
    ApiClient.get<{ success: boolean; data: LegalDocument | null }>(`/legal/${key}`)
      .then((res) => {
        if (!active || !res?.data) return;
        docCache.set(key, res.data);
        setDoc({
          title: res.data.title,
          updatedAt: res.data.updated_at_label,
          description: res.data.description,
          sections: res.data.sections,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [key]);

  return doc;
}
