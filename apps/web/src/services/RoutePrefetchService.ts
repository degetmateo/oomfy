import { QueryClient } from '@tanstack/react-query';
import { Publication, PublicUser } from '@oomfy/shared';
import { ApiClient } from './api.js';
import { ChatController } from '../controllers/ChatController.js';
import { NotificationController } from '../controllers/NotificationController.js';
import { useAuthStore } from '../stores/authStore.js';
import { useEntityRegistryStore } from '../stores/entityRegistryStore.js';
import { userIdentityMap } from '../models/UserIdentityMap.js';
import { publicationIdentityMap } from '../models/PublicationIdentityMap.js';
import { resolveMediaUrl } from '../utils/mediaUrl.js';
import { ImageMemoryCache } from '../utils/imageCache.js';
import { loadSavedTimelineTab } from '../components/publication/HomeTimelineTabs.js';

const PREFETCH_STALE_MS = 2 * 60 * 1000;
const STATIC_TOP_ROUTES = new Set([
  'signin', 'signup', 'verify', 'reset-password', 'explore', 'notifications',
  'chats', 'radio', 'bookmarks', 'invites', 'settings', 'admin', 'moderation', 'terms', 'privacy', 'external',
]);
const nextCursorParam = (lastPage: { data?: Publication[]; next_cursor?: string | null }) => {
  if (lastPage && 'next_cursor' in lastPage) return lastPage.next_cursor || undefined;
  return Array.isArray(lastPage?.data) && lastPage.data.length >= 20 ? lastPage.data[lastPage.data.length - 1]?.id : undefined;
};

export class RoutePrefetchService {
  private static async fetchCursorPage(url: string): Promise<{ success: boolean; data: Publication[] }> {
    const fetchedAt = Date.now();
    const res = await ApiClient.get<{ success: boolean; data: Publication[] }>(url);
    const items = res?.data || [];
    const registry = useEntityRegistryStore.getState();
    registry.ingestPublications(items, fetchedAt);
    const authors = items.flatMap((p) => [p?.author, p?.target_publication?.author]).filter(Boolean);
    if (authors.length > 0) {
      registry.ingestUsers(authors as unknown as PublicUser[], fetchedAt);
      authors.forEach((a) => a?.icon_url && ImageMemoryCache.preload(resolveMediaUrl(a.icon_url)));
    }
    return res;
  }

  private static prefetchCursorFeed(queryClient: QueryClient, queryKey: unknown[], baseUrl: string): void {
    const sep = baseUrl.includes('?') ? '&' : '?';
    queryClient.prefetchInfiniteQuery({
      queryKey,
      queryFn: ({ pageParam }) => this.fetchCursorPage(pageParam ? `${baseUrl}${sep}older_id=${pageParam}` : baseUrl),
      initialPageParam: null as string | null,
      getNextPageParam: nextCursorParam,
      staleTime: PREFETCH_STALE_MS,
    }).catch(() => {});
  }

  public static prefetchProfileTab(queryClient: QueryClient, username: string, tab: 'posts' | 'replies' | 'media' | 'likes'): void {
    const normalized = username.trim().toLowerCase();
    const p = new URLSearchParams({ limit: '20' });
    if (tab === 'likes') p.append('liked_by', normalized);
    else if (tab === 'media') {
      p.append('author_username', normalized);
      p.append('has_media', 'true');
    } else {
      p.append('author_username', normalized);
      p.append('type', tab === 'replies' ? 'reply' : 'posts');
    }
    this.prefetchCursorFeed(queryClient, ['user-posts', normalized, tab], `/publications?${p.toString()}`);
  }

  public static prefetchRouteData(queryClient: QueryClient, path: string): void {
    const cleanPath = path.split('?')[0];
    const isAuthenticated = useAuthStore.getState().isAuthenticated;
    if (!isAuthenticated) {
      const profileMatch = cleanPath.match(/^\/([a-zA-Z0-9_]{3,30})$/);
      if (profileMatch && !STATIC_TOP_ROUTES.has(profileMatch[1].toLowerCase())) {
        const username = profileMatch[1].toLowerCase();
        queryClient.prefetchQuery({
          queryKey: ['profile', username],
          queryFn: () => ApiClient.get<{ success: boolean; data: PublicUser }>(`/members/${username}`),
          staleTime: PREFETCH_STALE_MS,
        }).catch(() => {});
      }
      return;
    }
    if (cleanPath === '/') {
      const tab = loadSavedTimelineTab();
      if (tab === 'foryou') {
        queryClient.prefetchInfiniteQuery({
          queryKey: ['feed', 'foryou'],
          queryFn: ({ pageParam }) =>
            this.fetchCursorPage(`/timeline/for-you?limit=20${pageParam ? `&cursor=${encodeURIComponent(String(pageParam))}` : ''}`),
          initialPageParam: null as string | null,
          getNextPageParam: nextCursorParam,
          staleTime: PREFETCH_STALE_MS,
        }).catch(() => {});
      } else if (tab === 'following') {
        this.prefetchCursorFeed(queryClient, ['feed', 'following'], '/publications?feed=following&limit=20');
      } else {
        this.prefetchCursorFeed(queryClient, ['feed', 'global'], '/publications?limit=20');
      }
      return;
    }
    if (cleanPath === '/explore') {
      const filters = { author: '', since: '', until: '', hasMedia: false };
      this.prefetchCursorFeed(queryClient, ['explore-posts', '', filters], '/publications?limit=20');
      return;
    }
    if (cleanPath === '/notifications') {
      queryClient.prefetchInfiniteQuery({
        queryKey: ['notifications-infinite-list'],
        queryFn: ({ pageParam }) => NotificationController.fetchPage(pageParam ? String(pageParam) : undefined, queryClient),
        initialPageParam: '' as string,
        getNextPageParam: NotificationController.getNextPageParam,
        staleTime: 10_000,
      }).catch(() => {});
      return;
    }
    if (cleanPath === '/chats') {
      queryClient.prefetchQuery({ queryKey: ['chats'], queryFn: () => ChatController.fetchChats(queryClient), staleTime: 10_000 }).catch(() => {});
      return;
    }
    if (cleanPath === '/radio') {
      queryClient.prefetchQuery({ queryKey: ['active-radios'], queryFn: () => ApiClient.get<any>('/radios?limit=12'), staleTime: PREFETCH_STALE_MS }).catch(() => {});
      return;
    }
    if (cleanPath === '/bookmarks') {
      queryClient.prefetchQuery({ queryKey: ['bookmark-folders'], queryFn: () => ApiClient.get<any>('/bookmarks/folders').then((r) => r?.data || []), staleTime: PREFETCH_STALE_MS }).catch(() => {});
      queryClient.prefetchQuery({ queryKey: ['bookmarks', 'all'], queryFn: () => ApiClient.get<any>('/bookmarks?limit=50&offset=0').then((r) => r?.data || { items: [], hasMore: false }), staleTime: PREFETCH_STALE_MS }).catch(() => {});
      return;
    }
    const profileMatch = cleanPath.match(/^\/([a-zA-Z0-9_]{3,30})$/);
    if (profileMatch && !STATIC_TOP_ROUTES.has(profileMatch[1].toLowerCase())) {
      const username = profileMatch[1].toLowerCase();
      queryClient.prefetchQuery({
        queryKey: ['profile', username],
        queryFn: async () => {
          const fetchedAt = Date.now();
          const res = await ApiClient.get<{ success: boolean; data: PublicUser }>(`/members/${username}`);
          if (res?.data) {
            userIdentityMap.ingest([res.data], fetchedAt, true);
            if (res.data.pinned_publication) publicationIdentityMap.ingest([res.data.pinned_publication], fetchedAt);
            if (res.data.icon_url) ImageMemoryCache.preload(resolveMediaUrl(res.data.icon_url));
          }
          return res;
        },
        staleTime: PREFETCH_STALE_MS,
      }).catch(() => {});
      this.prefetchProfileTab(queryClient, username, 'posts');
    }
  }
}
