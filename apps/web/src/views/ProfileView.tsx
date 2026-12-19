import React from 'react';
import { useInterfaceMode } from '../interfaces/core/InterfaceModeContext.js';
import { DesktopProfileView } from '../interfaces/desktop/views/DesktopProfileView.js';
import { MobileProfileView } from '../interfaces/mobile/views/MobileProfileView.js';

export const ProfileView: React.FC = () => {
  const { isMobile } = useInterfaceMode();
  return isMobile ? <MobileProfileView /> : <DesktopProfileView />;
};
