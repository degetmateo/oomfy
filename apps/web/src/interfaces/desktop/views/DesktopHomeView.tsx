import React from 'react';
import { SITE_URL } from '@oomfy/shared';
import { MobileOnlineFollowingButton } from '../../../components/layout/MobileOnlineFollowingButton.js';
import { SeoHead } from '../../../components/common/SeoHead.js';
import { PublicationCreator } from '../../../components/publication/PublicationCreator.js';
import { GuestHomeAuthView } from '../../../components/auth/GuestHomeAuthView.js';
import { HomeTimelineTabs } from '../../../components/publication/HomeTimelineTabs.js';
import { useAuthStore } from '../../../stores/authStore.js';
import { useHomeFeedViewModel } from '../../../hooks/useHomeFeedViewModel.js';
import { HomeFeedPanels } from '../../shared/HomeFeedPanels.js';
import { DesktopHeader } from '../layout/DesktopHeader.js';

const AuthenticatedDesktopHomeView: React.FC = () => {
  const vm = useHomeFeedViewModel();

  return (
    <div className="flex flex-col min-h-screen font-mono relative">
      <SeoHead
        title="oomfy — Para la oomfiada"
        description="Explora publicaciones, debates, arte digital, gaming y comunidades en tiempo real en oomfy."
        canonicalPath="/"
        jsonLd={{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'oomfy', url: SITE_URL }}
      />
      <DesktopHeader title="Inicio">
        <MobileOnlineFollowingButton />
      </DesktopHeader>
      <HomeTimelineTabs
        activeTab={vm.activeTab}
        onTabChange={vm.handleTabChange}
        onActiveTabReselect={vm.handleActiveTabReselect}
        isRefreshing={vm.isRefreshing}
      />
      <PublicationCreator />
      <HomeFeedPanels vm={vm} />
    </div>
  );
};

export const DesktopHomeView: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (!isAuthenticated) return <GuestHomeAuthView />;
  return <AuthenticatedDesktopHomeView />;
};
