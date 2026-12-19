import React, { Suspense, lazy } from 'react';
import { AppBootScreen } from '../../components/common/AppBootScreen.js';
import { useInterfaceMode } from './InterfaceModeContext.js';
import { loadDesktopApp, loadMobileApp } from './interfaceMode.js';

const DesktopApp = lazy(loadDesktopApp);
const MobileApp = lazy(loadMobileApp);

export const InterfaceRouter: React.FC = () => {
  const { isMobile } = useInterfaceMode();

  return (
    <Suspense fallback={<AppBootScreen />}>
      {isMobile ? <MobileApp /> : <DesktopApp />}
    </Suspense>
  );
};
