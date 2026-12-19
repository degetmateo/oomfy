import React from 'react';
import { useInterfaceMode } from '../interfaces/core/InterfaceModeContext.js';
import { DesktopRadioView } from '../interfaces/desktop/views/DesktopRadioView.js';
import { MobileRadioView } from '../interfaces/mobile/views/MobileRadioView.js';

export const RadioView: React.FC = () => {
  const { isMobile } = useInterfaceMode();
  return isMobile ? <MobileRadioView /> : <DesktopRadioView />;
};
