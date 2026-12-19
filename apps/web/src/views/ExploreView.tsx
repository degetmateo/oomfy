import React from 'react';
import { useInterfaceMode } from '../interfaces/core/InterfaceModeContext.js';
import { DesktopExploreView } from '../interfaces/desktop/views/DesktopExploreView.js';
import { MobileExploreView } from '../interfaces/mobile/views/MobileExploreView.js';

export const ExploreView: React.FC = () => {
  const { isMobile } = useInterfaceMode();
  return isMobile ? <MobileExploreView /> : <DesktopExploreView />;
};
