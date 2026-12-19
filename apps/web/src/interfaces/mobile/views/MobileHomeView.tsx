import React from 'react';
import { SITE_URL } from '@oomfy/shared';
import { MobileOnlineFollowingButton } from '../../../components/layout/MobileOnlineFollowingButton.js';
import { PullToRefresh } from '../../../components/common/PullToRefresh.js';
import { SeoHead } from '../../../components/common/SeoHead.js';
import { GuestHomeAuthView } from '../../../components/auth/GuestHomeAuthView.js';
import { HOME_TIMELINE_TABS, HomeTimelineTabs } from '../../../components/publication/HomeTimelineTabs.js';
import { useAuthStore } from '../../../stores/authStore.js';
import { useHomeFeedViewModel } from '../../../hooks/useHomeFeedViewModel.js';
import { useTabSwipe } from '../../../hooks/useTabSwipe.js';
import { HomeFeedPanels } from '../../shared/HomeFeedPanels.js';
import { MobileHeader } from '../layout/MobileHeader.js';

const AuthenticatedMobileHomeView: React.FC = () => {
  const vm = useHomeFeedViewModel();
  const { touchHandlers } = useTabSwipe({
    tabs: HOME_TIMELINE_TABS,
    activeTab: vm.activeTab,
    onTabChange: vm.handleTabChange,
  });

  return (
    <PullToRefresh onRefresh={vm.handleRefresh}>
      <div {...touchHandlers} className="flex flex-col min-h-screen font-mono relative">
        <SeoHead
          title="oomfy — Para la oomfiada"
          description="Explora publicaciones, debates, arte digital, gaming y comunidades en tiempo real en oomfy."
          canonicalPath="/"
          jsonLd={{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'oomfy', url: SITE_URL }}
        />
        <MobileHeader title="Inicio" onRefresh={vm.handleRefresh} isRefreshing={vm.isRefreshing} hideRefreshOnMobile>
          <MobileOnlineFollowingButton />
        </MobileHeader>
        <HomeTimelineTabs activeTab={vm.activeTab} onTabChange={vm.handleTabChange} />
        <HomeFeedPanels vm={vm} />
      </div>
    </PullToRefresh>
  );
};

export const MobileHomeView: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (!isAuthenticated) return <GuestHomeAuthView />;
  return <AuthenticatedMobileHomeView />;
};
