import React from 'react';
import { useInterfaceMode } from '../interfaces/core/InterfaceModeContext.js';
import { DesktopNotificationsView } from '../interfaces/desktop/views/DesktopNotificationsView.js';
import { MobileNotificationsView } from '../interfaces/mobile/views/MobileNotificationsView.js';

export const NotificationsView: React.FC = () => {
  const { isMobile } = useInterfaceMode();
  return isMobile ? <MobileNotificationsView /> : <DesktopNotificationsView />;
};
