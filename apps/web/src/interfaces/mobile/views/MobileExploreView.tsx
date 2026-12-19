import React from 'react';
import { MobileOnlineFollowingButton } from '../../../components/layout/MobileOnlineFollowingButton.js';
import { PullToRefresh } from '../../../components/common/PullToRefresh.js';
import { EXPLORE_TABS, useExploreViewModel } from '../../../hooks/useExploreViewModel.js';
import { useTabSwipe } from '../../../hooks/useTabSwipe.js';
import { ExploreResultsSection } from '../../shared/ExploreResultsSection.js';
import { MobileHeader } from '../layout/MobileHeader.js';

export const MobileExploreView: React.FC = () => {
  const vm = useExploreViewModel();
  const { touchHandlers } = useTabSwipe({
    tabs: EXPLORE_TABS,
    activeTab: vm.activeTab,
    onTabChange: vm.setActiveTab,
  });

  return (
    <PullToRefresh onRefresh={vm.handleRefresh}>
      <div {...touchHandlers} className="flex flex-col min-h-screen font-mono">
        <MobileHeader
          title="Explorar"
          onRefresh={vm.handleRefresh}
          isRefreshing={vm.isRefreshing}
          hideRefreshOnMobile
        >
          <MobileOnlineFollowingButton />
        </MobileHeader>
        <ExploreResultsSection vm={vm} />
      </div>
    </PullToRefresh>
  );
};
