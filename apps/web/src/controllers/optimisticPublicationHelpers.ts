import { QueryClient } from '@tanstack/react-query';
import { CreatePollInput, MediaWarning, Publication, PublicUser } from '@oomfy/shared';
import { ApiClient } from '../services/api.js';
import { PublicationCacheService } from '../services/PublicationCacheService.js';
import { useToastStore } from '../stores/toastStore.js';
import { generateIdempotencyKey, withIdempotencyKey } from '../utils/idempotencyKey.js';
import { buildOptimisticPublication } from './optimisticPublicationFactory.js';
import {
  insertOptimisticPublication,
  commitOptimisticPublication,
  rollbackOptimisticPublication,
} from './optimisticPublicationCache.js';

export interface OptimisticMeta {
  content: string;
  files: File[];
  gifs: string[];
  fileWarnings?: (MediaWarning | null)[];
  gifWarnings?: (MediaWarning | null)[];
  poll?: CreatePollInput | null;
  excludedReplyMentions?: string[];
  idempotencyKey?: string;
}

export function submitOptimisticPublication(
  queryClient: QueryClient,
  formData: FormData,
  user: PublicUser | null,
  meta: OptimisticMeta,
  quotedPublication?: Publication | null
): void {
  const showToast = useToastStore.getState().showToast;
  const reqOpts = withIdempotencyKey(meta.idempotencyKey || generateIdempotencyKey('pub'));
  if (!user) {
    ApiClient.post('/publications', formData, reqOpts).then(
      () => showToast('¡Publicación enviada!', 'success'),
      () => showToast('Ha ocurrido un error al enviar la publicación', 'error')
    );
    return;
  }

  const optimistic = buildOptimisticPublication({
    user,
    content: meta.content,
    files: meta.files,
    gifs: meta.gifs,
    fileWarnings: meta.fileWarnings,
    gifWarnings: meta.gifWarnings,
    type: quotedPublication ? 'quote' : 'default',
    targetPublication: quotedPublication || null,
    poll: meta.poll ?? null,
  });
  insertOptimisticPublication(queryClient, optimistic);

  ApiClient.post<{ success?: boolean; data?: Publication }>('/publications', formData, reqOpts).then(
    (res) => {
      if (res?.data) commitOptimisticPublication(queryClient, optimistic.id, res.data);
      else PublicationCacheService.invalidatePublicationLists(queryClient);
      showToast('¡Publicación enviada!', 'success');
    },
    () => {
      rollbackOptimisticPublication(queryClient, optimistic);
      showToast('Ha ocurrido un error al enviar la publicación', 'error');
    }
  );
}

export function submitOptimisticReply(
  queryClient: QueryClient,
  formData: FormData,
  user: PublicUser | null,
  parentPublication: Publication,
  meta: OptimisticMeta
): void {
  const showToast = useToastStore.getState().showToast;
  const reqOpts = withIdempotencyKey(meta.idempotencyKey || generateIdempotencyKey('reply'));
  if (!user) {
    ApiClient.post('/publications', formData, reqOpts).then(
      () => {
        queryClient.invalidateQueries({ queryKey: ['publication', parentPublication.id] });
        showToast('¡Respuesta enviada!', 'success');
      },
      () => showToast('Ha ocurrido un error al enviar la respuesta', 'error')
    );
    return;
  }

  const optimistic = buildOptimisticPublication({
    user,
    content: meta.content,
    files: meta.files,
    gifs: meta.gifs,
    fileWarnings: meta.fileWarnings,
    gifWarnings: meta.gifWarnings,
    type: 'reply',
    targetPublication: parentPublication,
    excludedReplyMentions: meta.excludedReplyMentions,
  });
  insertOptimisticPublication(queryClient, optimistic);

  ApiClient.post<{ success?: boolean; data?: Publication }>('/publications', formData, reqOpts).then(
    (res) => {
      if (res?.data) commitOptimisticPublication(queryClient, optimistic.id, res.data);
      showToast('¡Respuesta enviada!', 'success');
    },
    () => {
      rollbackOptimisticPublication(queryClient, optimistic);
      showToast('Ha ocurrido un error al enviar la respuesta', 'error');
    }
  );
}
