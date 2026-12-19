import React from 'react';
import { useInterfaceMode } from '../interfaces/core/InterfaceModeContext.js';
import { DesktopPublicationDetailView } from '../interfaces/desktop/views/DesktopPublicationDetailView.js';
import { MobilePublicationDetailView } from '../interfaces/mobile/views/MobilePublicationDetailView.js';

export const PublicationDetailView: React.FC = () => {
  const { isMobile } = useInterfaceMode();
  return isMobile ? <MobilePublicationDetailView /> : <DesktopPublicationDetailView />;
};
