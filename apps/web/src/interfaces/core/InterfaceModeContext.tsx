import React, { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import { useUIStore } from '../../stores/uiStore.js';
import {
  InterfaceMode,
  MOBILE_INTERFACE_MEDIA_QUERY,
  WIDE_DESKTOP_MEDIA_QUERY,
  preloadInterfaceBundle,
} from './interfaceMode.js';

export interface InterfaceModeContextValue {
  mode: InterfaceMode;
  isMobile: boolean;
  isDesktop: boolean;
  isWideDesktop: boolean;
  hasProvider: boolean;
}

const InterfaceModeContext = createContext<InterfaceModeContextValue | null>(null);

interface InterfaceModeProviderProps {
  children: React.ReactNode;
  forcedMode?: InterfaceMode;
}

function clearMobileTransientState(): void {
  const ui = useUIStore.getState();
  if (ui.isMobileDrawerOpen) ui.closeMobileDrawer();
  if (ui.isMobileChatRoomOpen) ui.setMobileChatRoomOpen(false);
  if (typeof document !== 'undefined') {
    document.body.classList.remove('keyboard-open', 'mobile-chat-room-open');
    document.documentElement.classList.remove('mobile-chat-room-open');
  }
}

export const InterfaceModeProvider: React.FC<InterfaceModeProviderProps> = ({
  children,
  forcedMode,
}) => {
  const mqMobile = useMediaQuery(MOBILE_INTERFACE_MEDIA_QUERY, false, !forcedMode);
  const mqWide = useMediaQuery(WIDE_DESKTOP_MEDIA_QUERY, true, !forcedMode);

  const mode: InterfaceMode = forcedMode ?? (mqMobile ? 'mobile' : 'desktop');
  const isMobile = mode === 'mobile';
  const isDesktop = !isMobile;
  const isWideDesktop = forcedMode ? forcedMode === 'desktop' : isDesktop && mqWide;
  const prevModeRef = useRef<InterfaceMode>(mode);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.interface = mode;
    }
    if (import.meta.env.MODE !== 'test') {
      preloadInterfaceBundle(mode);
    }
    if (prevModeRef.current === 'mobile' && mode === 'desktop') {
      clearMobileTransientState();
    }
    prevModeRef.current = mode;
  }, [mode]);

  const value = useMemo<InterfaceModeContextValue>(
    () => ({ mode, isMobile, isDesktop, isWideDesktop, hasProvider: true }),
    [mode, isMobile, isDesktop, isWideDesktop]
  );

  return (
    <InterfaceModeContext.Provider value={value}>
      {children}
    </InterfaceModeContext.Provider>
  );
};

export function useInterfaceMode(): InterfaceModeContextValue {
  const ctx = useContext(InterfaceModeContext);
  const fallbackMobile = useMediaQuery(MOBILE_INTERFACE_MEDIA_QUERY, false, ctx === null);
  const fallbackWide = useMediaQuery(WIDE_DESKTOP_MEDIA_QUERY, true, ctx === null);

  return useMemo<InterfaceModeContextValue>(() => {
    if (ctx !== null) return ctx;
    const isMobile = fallbackMobile;
    return {
      mode: isMobile ? 'mobile' : 'desktop',
      isMobile,
      isDesktop: !isMobile,
      isWideDesktop: !isMobile && fallbackWide,
      hasProvider: false,
    };
  }, [ctx, fallbackMobile, fallbackWide]);
}
