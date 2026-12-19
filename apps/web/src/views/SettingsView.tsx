import React from 'react';
import { useInterfaceMode } from '../interfaces/core/InterfaceModeContext.js';
import { DesktopSettingsView } from '../interfaces/desktop/views/DesktopSettingsView.js';
import { MobileSettingsView } from '../interfaces/mobile/views/MobileSettingsView.js';

export const SettingsView: React.FC = () => {
  const { isMobile } = useInterfaceMode();
  return isMobile ? <MobileSettingsView /> : <DesktopSettingsView />;
};
