import React from 'react';
import { useInterfaceMode } from '../interfaces/core/InterfaceModeContext.js';
import { DesktopChatsView } from '../interfaces/desktop/views/DesktopChatsView.js';
import { MobileChatsView } from '../interfaces/mobile/views/MobileChatsView.js';

export const ChatsView: React.FC = () => {
  const { isMobile } = useInterfaceMode();
  return isMobile ? <MobileChatsView /> : <DesktopChatsView />;
};
