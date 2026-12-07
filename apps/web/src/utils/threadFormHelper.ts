import { CreatePollInput, MediaWarning, Publication } from '@oomfy/shared';

export interface ThreadDraftItem {
  id: string;
  content: string;
  files: File[];
  fileWarnings: (MediaWarning | null)[];
  gifs: string[];
  gifWarnings: (MediaWarning | null)[];
}

let draftSeq = 0;

export function createEmptyDraft(): ThreadDraftItem {
  draftSeq += 1;
  return {
    id: `draft-${Date.now()}-${draftSeq}-${Math.random().toString(36).slice(2, 6)}`,
    content: '',
    files: [],
    fileWarnings: [],
    gifs: [],
    gifWarnings: [],
  };
}

export function generateThreadIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `thread-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function draftHasContent(item: ThreadDraftItem, hasQuote = false, hasPoll = false): boolean {
  return Boolean(item.content.trim() || item.files.length > 0 || item.gifs.length > 0 || hasQuote || hasPoll);
}

export function buildThreadFormData(params: {
  items: ThreadDraftItem[];
  quotedPublication?: Publication | null;
  poll?: CreatePollInput | null;
}): FormData {
  const formData = new FormData();
  if (params.quotedPublication) {
    formData.append('type', 'quote');
    formData.append('target_id', params.quotedPublication.id);
  }
  const postsPayload = params.items.map((item, index) => {
    item.files.forEach((file) => formData.append(`images_${index}`, file));
    return {
      content: item.content.trim() || null,
      ...(item.fileWarnings.some(Boolean) ? { image_warnings: item.fileWarnings } : {}),
      ...(item.gifs.length > 0
        ? { tenor: item.gifs.map((src, gifIdx) => ({ src, index: gifIdx, ...(item.gifWarnings[gifIdx] ? { warning: item.gifWarnings[gifIdx] } : {}) })) }
        : {}),
      ...(index === 0 && params.poll ? { poll: params.poll } : {}),
    };
  });
  formData.append('posts', JSON.stringify(postsPayload));
  return formData;
}
