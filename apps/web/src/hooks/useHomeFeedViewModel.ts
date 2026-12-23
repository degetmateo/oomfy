import { useLayoutEffect, useRef, useState } from 'react';
import {
  HomeTimelineTab,
  HOME_TIMELINE_STORAGE_KEY,
  loadSavedTimelineTab,
} from '../components/publication/HomeTimelineTabs.js';
import { useViewActive } from '../contexts/ViewActivityContext.js';
import { useCursorFeed } from './useCursorFeed.js';
import { useCooldownAction } from './useCooldownAction.js';
import { useForYouViewTracker } from './useForYouViewTracker.js';
import { useTimelineAutoRefresh } from './useTimelineAutoRefresh.js';
import { safeLocalSet } from '../utils/safeStorage.js';

export const DESKTOP_TIMELINE_REFRESH_COOLDOWN_MS = 10_000;

export function useHomeFeedViewModel() {
  const isViewActive = useViewActive();
  const [activeTab, setActiveTab] = useState<HomeTimelineTab>(() => loadSavedTimelineTab());
  const refreshCooldown = useCooldownAction(DESKTOP_TIMELINE_REFRESH_COOLDOWN_MS);
  const tabScrollRef = useRef<Record<HomeTimelineTab, number>>({ foryou: 0, global: 0, following: 0 });
  const prevTabRef = useRef<HomeTimelineTab>(activeTab);

  const buildGlobalUrl = (olderId: string | null) =>
    `/publications${olderId ? `?older_id=${olderId}&limit=20` : '?limit=20'}`;
  const buildFollowingUrl = (olderId: string | null) =>
    `/publications?feed=following&limit=20${olderId ? `&older_id=${olderId}` : ''}`;
  const buildForYouUrl = (cursor: string | null) =>
    `/timeline/for-you?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;

  const forYouFeed = useCursorFeed({
    queryKey: ['feed', 'foryou'],
    buildUrl: buildForYouUrl,
    enabled: activeTab === 'foryou',
  });
  const globalFeed = useCursorFeed({
    queryKey: ['feed', 'global'],
    buildUrl: buildGlobalUrl,
    enabled: activeTab === 'global',
  });
  const followingFeed = useCursorFeed({
    queryKey: ['feed', 'following'],
    buildUrl: buildFollowingUrl,
    enabled: activeTab === 'following',
  });

  const forYouListRef = useForYouViewTracker({
    enabled: isViewActive && activeTab === 'foryou',
    postCount: forYouFeed.posts.length,
  });
  const globalAutoRefresh = useTimelineAutoRefresh({
    queryKey: ['feed', 'global'],
    buildUrl: buildGlobalUrl,
    enabled: isViewActive && activeTab === 'global',
    currentPosts: globalFeed.posts,
  });
  const followingAutoRefresh = useTimelineAutoRefresh({
    queryKey: ['feed', 'following'],
    buildUrl: buildFollowingUrl,
    enabled: isViewActive && activeTab === 'following',
    currentPosts: followingFeed.posts,
  });
  const activeAutoRefresh = activeTab === 'following' ? followingAutoRefresh : globalAutoRefresh;

  const handleTabChange = (nextTab: HomeTimelineTab) => {
    if (nextTab === activeTab) return;
    if (isViewActive && typeof window !== 'undefined') tabScrollRef.current[activeTab] = window.scrollY || 0;
    globalAutoRefresh.clearUnseen();
    followingAutoRefresh.clearUnseen();
    setActiveTab(nextTab);
    safeLocalSet(HOME_TIMELINE_STORAGE_KEY, nextTab);
  };

  useLayoutEffect(() => {
    if (prevTabRef.current === activeTab) return;
    prevTabRef.current = activeTab;
    if (!isViewActive || typeof window === 'undefined' || typeof window.scrollTo !== 'function') return;
    const savedY = tabScrollRef.current[activeTab] ?? 0;
    try {
      window.scrollTo({ top: savedY, behavior: 'instant' as ScrollBehavior });
    } catch {
      window.scrollTo(0, savedY);
    }
  }, [activeTab, isViewActive]);

  const handleRefresh = async () => {
    activeAutoRefresh.clearUnseen();
    if (activeTab === 'foryou') await forYouFeed.refetch();
    else if (activeTab === 'global') await globalFeed.refetch();
    else await followingFeed.refetch();
  };

  const unseenCount = activeTab !== 'foryou' ? activeAutoRefresh.unseenNewCount : 0;
  const isRefreshing =
    activeTab === 'foryou'
      ? forYouFeed.isRefetching
      : activeTab === 'following'
        ? followingFeed.isRefetching
        : globalFeed.isRefetching;

  const handleActiveTabReselect = (tab: HomeTimelineTab) => {
    if (tab !== activeTab) return;
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (isRefreshing) return;
    refreshCooldown.runIfReady(tab, () => handleRefresh());
  };

  return {
    activeTab,
    handleTabChange,
    handleActiveTabReselect,
    handleRefresh,
    forYouFeed,
    globalFeed,
    followingFeed,
    forYouListRef,
    globalAutoRefresh,
    followingAutoRefresh,
    activeAutoRefresh,
    unseenCount,
    isRefreshing,
  };
}
