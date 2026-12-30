import { QueryClient } from '@tanstack/react-query';
import { CreatePollInput, CreateThreadResponse, Publication, PublicUser } from '@oomfy/shared';
import { ApiClient } from '../services/api.js';
import { publicationIdentityMap } from '../models/PublicationIdentityMap.js';
import { userIdentityMap } from '../models/UserIdentityMap.js';
import { useToastStore } from '../stores/toastStore.js';
import { buildPublicationFormData } from '../utils/publicationFormHelper.js';
import { ThreadDraftItem } from '../utils/threadFormHelper.js';
import { insertOptimisticPublication } from './optimisticPublicationCache.js';
import { submitOptimisticPublication } from './optimisticPublicationHelpers.js';

export function submitSingleDraftPublication(
  queryClient: QueryClient,
  draft: ThreadDraftItem,
  user: PublicUser | null,
  quotedPublication?: Publication | null,
  poll?: CreatePollInput | null,
  idempotencyKey?: string
): void {
  const trimmed = draft.content.trim();
  const formData = buildPublicationFormData({
    content: trimmed, files: draft.files, gifs: draft.gifs,
    fileWarnings: draft.fileWarnings, gifWarnings: draft.gifWarnings, quotedPublication, poll,
  });
  submitOptimisticPublication(queryClient, formData, user, {
    content: trimmed, files: [...draft.files], gifs: [...draft.gifs],
    fileWarnings: [...draft.fileWarnings], gifWarnings: [...draft.gifWarnings], poll,
    idempotencyKey,
  }, quotedPublication);
}

export async function submitThreadPublication(
  queryClient: QueryClient,
  formData: FormData,
  idempotencyKey: string
): Promise<CreateThreadResponse> {
  const showToast = useToastStore.getState().showToast;
  try {
    const res = await ApiClient.post<{ success?: boolean; data?: CreateThreadResponse }>(
      '/publications/threads',
      formData,
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    const data = res?.data;
    if (!data?.root) throw new Error('Respuesta inválida del servidor.');

    insertOptimisticPublication(queryClient, data.root);
    if (data.publications.length > 1) {
      publicationIdentityMap.ingest(data.publications.slice(1), Date.now());
      userIdentityMap.patch(data.root.author.username, (u) => ({
        ...u,
        publication_count: (u.publication_count || 0) + (data.publications.length - 1),
      }));
    }
    showToast('¡Hilo publicado!', 'success');
    return data;
  } catch (err: any) {
    showToast(err?.message || 'Ha ocurrido un error al publicar el hilo', 'error');
    throw err;
  }
}
