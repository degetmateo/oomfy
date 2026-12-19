export type InterfaceMode = 'desktop' | 'mobile';

export const INTERFACE_BREAKPOINT_PX = 768;
export const WIDE_DESKTOP_BREAKPOINT_PX = 1024;

export const MOBILE_INTERFACE_MEDIA_QUERY = `(max-width: ${INTERFACE_BREAKPOINT_PX - 1}px)`;
export const DESKTOP_INTERFACE_MEDIA_QUERY = `(min-width: ${INTERFACE_BREAKPOINT_PX}px)`;
export const WIDE_DESKTOP_MEDIA_QUERY = `(min-width: ${WIDE_DESKTOP_BREAKPOINT_PX}px)`;

export function resolveInterfaceMode(): InterfaceMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'desktop';
  }
  try {
    return window.matchMedia(MOBILE_INTERFACE_MEDIA_QUERY).matches ? 'mobile' : 'desktop';
  } catch {
    return 'desktop';
  }
}

export const loadDesktopApp = () => import('../desktop/DesktopApp.js');
export const loadMobileApp = () => import('../mobile/MobileApp.js');

export function preloadInterfaceBundle(mode: InterfaceMode): void {
  const loader = mode === 'mobile' ? loadMobileApp : loadDesktopApp;
  void loader().catch(() => {});
}
