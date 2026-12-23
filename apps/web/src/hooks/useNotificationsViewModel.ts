import { useCallback, useId, useLayoutEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { NotificationTab } from '@oomfy/shared';
import { NotificationController } from '../controllers/NotificationController.js';
import { useViewActive } from '../contexts/ViewActivityContext.js';
import { useInfiniteScroll } from './useInfiniteScroll.js';
import { useNotificationsList } from './useNotificationsList.js';
import { useViewSearchParams } from './useViewSearchParams.js';

function parseNotificationTab(raw: string | null): NotificationTab {
  return raw === 'quotes' || raw === 'mentions' ? raw : 'all';
}

export function useNotificationsViewModel() {
  const [searchParams, setSearchParams] = useViewSearchParams();
  const queryClient = useQueryClient();
  const isViewActive = useViewActive();
  const baseId = useId();

  const activeTab = parseNotificationTab(searchParams.get('tab'));
  const list = useNotificationsList(activeTab);
  const loadMoreRef = useInfiniteScroll(list.loadMore, list.hasNextPage && !list.isFetchingNextPage);

  const tabScrollRef = useRef<Record<NotificationTab, number>>({ all: 0, quotes: 0, mentions: 0 });
  const prevTabRef = useRef<NotificationTab>(activeTab);

  const handleTabChange = useCallback((nextTab: NotificationTab) => {
    if (nextTab === activeTab) return;
    if (isViewActive && typeof window !== 'undefined') {
      tabScrollRef.current[activeTab] = window.scrollY || 0;
    }
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === 'all') nextParams.delete('tab');
    else nextParams.set('tab', nextTab);
    setSearchParams(nextParams, { replace: true });
  }, [activeTab, isViewActive, searchParams, setSearchParams]);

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

  const handleActiveTabReselect = useCallback((tab: NotificationTab) => {
    if (tab !== activeTab) return;
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (!list.isRefetching) {
      void list.refresh();
    }
  }, [activeTab, list]);

  const handlePrefetchTab = useCallback((tab: NotificationTab) => {
    NotificationController.prefetchTab(tab, queryClient);
  }, [queryClient]);

  return {
    activeTab,
    baseId,
    list,
    isViewActive,
    loadMoreRef,
    handleTabChange,
    handleActiveTabReselect,
    handlePrefetchTab,
  };
}
