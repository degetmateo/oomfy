import React from 'react';
import { useInterfaceMode } from '../interfaces/core/InterfaceModeContext.js';
import { DesktopHomeView } from '../interfaces/desktop/views/DesktopHomeView.js';
import { MobileHomeView } from '../interfaces/mobile/views/MobileHomeView.js';

export const HomeView: React.FC = () => {
  const { isMobile } = useInterfaceMode();
  return isMobile ? <MobileHomeView /> : <DesktopHomeView />;
};
