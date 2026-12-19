import React from 'react';
import { useInterfaceMode } from '../../interfaces/core/InterfaceModeContext.js';
import { DesktopLayout } from '../../interfaces/desktop/layout/DesktopLayout.js';
import { MobileLayout } from '../../interfaces/mobile/layout/MobileLayout.js';

export const AppLayout: React.FC = () => {
  const { isMobile } = useInterfaceMode();
  return isMobile ? <MobileLayout /> : <DesktopLayout />;
};
