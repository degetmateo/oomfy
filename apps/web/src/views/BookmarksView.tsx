import React from 'react';
import { useInterfaceMode } from '../interfaces/core/InterfaceModeContext.js';
import { DesktopBookmarksView } from '../interfaces/desktop/views/DesktopBookmarksView.js';
import { MobileBookmarksView } from '../interfaces/mobile/views/MobileBookmarksView.js';

export const BookmarksView: React.FC = () => {
  const { isMobile } = useInterfaceMode();
  return isMobile ? <MobileBookmarksView /> : <DesktopBookmarksView />;
};
