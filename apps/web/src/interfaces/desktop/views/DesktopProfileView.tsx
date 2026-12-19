import React from 'react';
import { useParams } from 'react-router-dom';
import { useProfileViewModel } from '../../../hooks/useProfileViewModel.js';
import { ProfileContent } from '../../shared/ProfileContent.js';
import { DesktopHeader } from '../layout/DesktopHeader.js';

const DesktopProfileViewContent: React.FC<{ username: string; displayUsername: string }> = ({
  username,
  displayUsername,
}) => {
  const vm = useProfileViewModel(username, displayUsername);

  return (
    <div className="flex flex-col min-h-screen font-mono">
      <DesktopHeader
        title={vm.user?.name || `@${displayUsername}`}
        subtitle={vm.headerSubtitle}
        onRefresh={vm.handleRefresh}
        isRefreshing={vm.isRefreshing}
      />
      <ProfileContent username={username} displayUsername={displayUsername} vm={vm} />
    </div>
  );
};

export const DesktopProfileView: React.FC = () => {
  const { username } = useParams<{ username: string }>();
  const rawUsername = username?.trim() || '';
  const normalizedUsername = rawUsername.toLowerCase();
  return (
    <DesktopProfileViewContent
      key={normalizedUsername}
      username={normalizedUsername}
      displayUsername={rawUsername || normalizedUsername}
    />
  );
};
