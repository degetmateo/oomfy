import React from 'react';
import { MobileOnlineFollowingButton } from '../../../components/layout/MobileOnlineFollowingButton.js';
import { useExploreViewModel } from '../../../hooks/useExploreViewModel.js';
import { ExploreResultsSection } from '../../shared/ExploreResultsSection.js';
import { DesktopHeader } from '../layout/DesktopHeader.js';

export const DesktopExploreView: React.FC = () => {
  const vm = useExploreViewModel();

  return (
    <div className="flex flex-col min-h-screen font-mono">
      <DesktopHeader
        title="Explorar"
        onRefresh={vm.handleRefresh}
        isRefreshing={vm.isRefreshing}
        hideRefreshOnMobile
      >
        <MobileOnlineFollowingButton />
      </DesktopHeader>
      <ExploreResultsSection vm={vm} />
    </div>
  );
};
