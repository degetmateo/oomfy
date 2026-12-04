import React, { useState } from 'react';
import { Header } from '../components/layout/Header.js';
import { PullToRefresh } from '../components/common/PullToRefresh.js';
import { MemberInvitesSection } from '../components/settings/MemberInvitesSection.js';

export const InvitesView: React.FC = () => {
  const [refreshTick, setRefreshTick] = useState(0);

  const handleRefresh = async () => {
    setRefreshTick((t) => t + 1);
  };

  return (
    <PullToRefresh onRefresh={handleRefresh}>
      <div className="flex flex-col min-h-screen font-mono">
        <Header title="Invitaciones" subtitle="Genera códigos e invita amigos a oomfy" onRefresh={handleRefresh} />
        <MemberInvitesSection standalone refreshSignal={refreshTick} />
      </div>
    </PullToRefresh>
  );
};
