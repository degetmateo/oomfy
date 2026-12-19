import React from 'react';
import { useParams } from 'react-router-dom';
import { PullToRefresh } from '../../../components/common/PullToRefresh.js';
import { PROFILE_TABS, useProfileViewModel } from '../../../hooks/useProfileViewModel.js';
import { useTabSwipe } from '../../../hooks/useTabSwipe.js';
import { ProfileContent } from '../../shared/ProfileContent.js';
import { MobileHeader } from '../layout/MobileHeader.js';

const MobileProfileViewContent: React.FC<{ username: string; displayUsername: string }> = ({
  username,
  displayUsername,
}) => {
  const vm = useProfileViewModel(username, displayUsername);
  const { touchHandlers } = useTabSwipe({
    tabs: PROFILE_TABS,
    activeTab: vm.activeTab,
    onTabChange: vm.handleTabChange,
  });

  return (
    <PullToRefresh onRefresh={vm.handleRefresh} disabled={vm.isEditOpen || Boolean(vm.zoomedImage)}>
      <div {...(vm.isAuthenticated ? touchHandlers : {})} className="flex flex-col min-h-screen font-mono">
        <MobileHeader
          title={vm.user?.name || `@${displayUsername}`}
          subtitle={vm.headerSubtitle}
          onRefresh={vm.handleRefresh}
          isRefreshing={vm.isRefreshing}
          hideRefreshOnMobile
        />
        <ProfileContent username={username} displayUsername={displayUsername} vm={vm} />
      </div>
    </PullToRefresh>
  );
};

export const MobileProfileView: React.FC = () => {
  const { username } = useParams<{ username: string }>();
  const rawUsername = username?.trim() || '';
  const normalizedUsername = rawUsername.toLowerCase();
  return (
    <MobileProfileViewContent
      key={normalizedUsername}
      username={normalizedUsername}
      displayUsername={rawUsername || normalizedUsername}
    />
  );
};
