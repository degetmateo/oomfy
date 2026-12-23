import { QueryClient } from '@tanstack/react-query';
import { matchesNotificationTab, Notification, Publication } from '@oomfy/shared';
import { publicationIdentityMap } from '../models/PublicationIdentityMap.js';
import { applyUnmentionToPublication } from '../utils/replyMentionHelpers.js';

export const PUBLICATION_LIST_KEYS = ['feed', 'user-posts', 'explore-posts', 'topic-hub'] as const;

function mapPub(pub: Publication | null | undefined, id: string, updater: (p: Publication) => Publication): Publication | null | undefined {
  if (!pub) return pub;
  let next = pub.id === id ? updater(pub) : pub;
  if (next.target_publication) {
    const mappedTarget = mapPub(next.target_publication, id, updater);
    if (mappedTarget !== next.target_publication) next = { ...next, target_publication: mappedTarget };
  }
  return next;
}

export class PublicationCacheService {
  public static findInCache(queryClient: QueryClient, id?: string): Publication | undefined {
    if (!id) return undefined;
    const fromMap = publicationIdentityMap.get(id);
    if (fromMap) return fromMap;

    const detail = queryClient.getQueryData<{ publication?: Publication }>(['publication', id]);
    if (detail?.publication) return detail.publication;

    for (const prefix of PUBLICATION_LIST_KEYS) {
      for (const q of queryClient.getQueryCache().findAll({ queryKey: [prefix] })) {
        const data = q.state.data as { pages?: { data: Publication[] }[]; data?: Publication[] } | undefined;
        const found = data?.pages
          ? data.pages.flatMap((p) => p.data || []).find((p) => p.id === id)
          : data?.data?.find((p) => p.id === id);
        if (found) return found;
      }
    }
    return undefined;
  }

  public static getPlaceholderDetailData(queryClient: QueryClient, id?: string) {
    const post = this.findInCache(queryClient, id);
    if (!post) return undefined;
    const resolved = publicationIdentityMap.get(post.id) || post;
    const target = resolved.target_publication?.id
      ? (publicationIdentityMap.get(resolved.target_publication.id) || resolved.target_publication)
      : null;
    const isReply = resolved.type === 'reply';
    return {
      publication: target ? { ...resolved, target_publication: target } : resolved,
      ancestors: isReply && target ? [target] : [],
      total_ancestors: isReply && target ? 1 : 0,
      has_more_ancestors: false,
      replies: [],
    };
  }

  public static applyPatch(queryClient: QueryClient | null | undefined, id: string, updater: (p: Publication) => Publication, fallback?: Publication): void {
    if (!publicationIdentityMap.get(id) && fallback) publicationIdentityMap.seed([fallback]);
    publicationIdentityMap.patch(id, updater);
    if (!queryClient) return;

    for (const prefix of PUBLICATION_LIST_KEYS) {
      queryClient.setQueriesData({ queryKey: [prefix] }, (old: any) => {
        if (!old) return old;
        if (Array.isArray(old.pages)) {
          return { ...old, pages: old.pages.map((page: any) => ({ ...page, data: Array.isArray(page.data) ? page.data.map((p: Publication) => mapPub(p, id, updater)) : page.data })) };
        }
        if (Array.isArray(old.data)) return { ...old, data: old.data.map((p: Publication) => mapPub(p, id, updater)) };
        return old;
      });
    }

    queryClient.setQueriesData({ queryKey: ['publication'] }, (old: any) => {
      if (!old) return old;
      return {
        ...old,
        publication: mapPub(old.publication, id, updater),
        ancestors: Array.isArray(old.ancestors) ? old.ancestors.map((p: Publication) => mapPub(p, id, updater)) : old.ancestors,
        replies: Array.isArray(old.replies) ? old.replies.map((p: Publication) => mapPub(p, id, updater)) : old.replies,
        thread: Array.isArray(old.thread) ? old.thread.map((p: Publication) => mapPub(p, id, updater)) : old.thread,
      };
    });
  }

  public static applyThreadUnmention(
    queryClient: QueryClient | null | undefined,
    rootPublicationId: string,
    userId: string,
    username: string
  ): void {
    const apply = (p: Publication) => applyUnmentionToPublication(p, rootPublicationId, userId, username);
    publicationIdentityMap.patchWhere(apply);
    if (!queryClient) return;

    const mapOpt = (p: Publication | null | undefined) => (p ? apply(p) : p);
    for (const prefix of PUBLICATION_LIST_KEYS) {
      queryClient.setQueriesData({ queryKey: [prefix] }, (old: any) => {
        if (!old) return old;
        if (Array.isArray(old.pages)) {
          return { ...old, pages: old.pages.map((page: any) => ({ ...page, data: Array.isArray(page.data) ? page.data.map(mapOpt) : page.data })) };
        }
        if (Array.isArray(old.data)) return { ...old, data: old.data.map(mapOpt) };
        return old;
      });
    }

    queryClient.setQueriesData({ queryKey: ['publication'] }, (old: any) => {
      if (!old) return old;
      return {
        ...old,
        publication: mapOpt(old.publication),
        ancestors: Array.isArray(old.ancestors) ? old.ancestors.map(mapOpt) : old.ancestors,
        replies: Array.isArray(old.replies) ? old.replies.map(mapOpt) : old.replies,
        thread: Array.isArray(old.thread) ? old.thread.map(mapOpt) : old.thread,
      };
    });

    queryClient.setQueryData(['notifications-infinite-list', 'mentions'], (old: any) => {
      if (!old?.pages?.length) return old;
      return {
        ...old,
        pages: old.pages.map((page: any) => ({
          ...page,
          data: page?.data && Array.isArray(page.data.notifications)
            ? {
                ...page.data,
                notifications: page.data.notifications
                  .map((n: Notification) =>
                    n?.target_publication
                      ? { ...n, target_publication: apply(n.target_publication) }
                      : n
                  )
                  .filter((n: Notification) => matchesNotificationTab(n, 'mentions', { id: userId, username })),
              }
            : page?.data,
        })),
      };
    });
  }

  public static invalidatePublicationLists(queryClient: QueryClient): void {
    PUBLICATION_LIST_KEYS.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
    queryClient.invalidateQueries({ queryKey: ['weekly-top-publication'] });
  }

  public static primePublication(post: Publication): void {
    if (!post?.id) return;
    publicationIdentityMap.seed([post]);
  }
}
