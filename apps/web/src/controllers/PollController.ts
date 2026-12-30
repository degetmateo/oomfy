import { QueryClient } from '@tanstack/react-query';
import { PollUpdateEvent, PublicationPoll } from '@oomfy/shared';
import { ApiClient } from '../services/api.js';
import { withIdempotencyKey } from '../utils/idempotencyKey.js';
import { useAuthStore } from '../stores/authStore.js';
import { useToastStore } from '../stores/toastStore.js';
import { publicationIdentityMap } from '../models/PublicationIdentityMap.js';
import { PublicationCacheService } from '../services/PublicationCacheService.js';
import { PollDomainHelper } from '../models/PollDomainHelper.js';

export class PollController {
  public static async vote(
    postId: string,
    optionId: string,
    queryClient: QueryClient | null | undefined,
    onAuthRequired: () => void
  ): Promise<void> {
    if (!useAuthStore.getState().isAuthenticated) {
      onAuthRequired();
      return;
    }
    if (!optionId || postId.startsWith('temp-pub-')) return;

    const current = publicationIdentityMap.get(postId);
    const prevPoll = current?.poll;
    if (!prevPoll || prevPoll.viewer_voted_option_id || PollDomainHelper.isExpired(prevPoll)) return;

    const optimisticPoll = PollDomainHelper.applyOptimisticVote(prevPoll, optionId);
    const showToast = useToastStore.getState().showToast;

    publicationIdentityMap.setInFlight(postId, 1);
    PublicationCacheService.applyPatch(queryClient, postId, (p) => ({ ...p, poll: optimisticPoll }));

    try {
      const res = await ApiClient.post<{ success: boolean; data: PublicationPoll }>(
        `/publications/${postId}/poll/vote`,
        { option_id: optionId },
        withIdempotencyKey(`poll-vote:${postId}:${optionId}`.slice(0, 128))
      );
      if (res?.data) {
        PublicationCacheService.applyPatch(queryClient, postId, (p) => ({ ...p, poll: res.data }));
      }
    } catch (err: any) {
      PublicationCacheService.applyPatch(queryClient, postId, (p) => ({ ...p, poll: prevPoll }));
      showToast(err?.message || 'No se pudo registrar tu voto', 'error');
    } finally {
      publicationIdentityMap.setInFlight(postId, -1);
    }
  }

  public static applyRealtimePollUpdate(
    data: PollUpdateEvent,
    queryClient: QueryClient | null | undefined
  ): void {
    if (!data?.postId || !data?.poll) return;
    PublicationCacheService.applyPatch(queryClient, data.postId, (p) => ({
      ...p,
      poll: PollDomainHelper.mergeRealtimePoll(p.poll, data.poll),
    }));
  }
}
