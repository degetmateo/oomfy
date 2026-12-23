import { useLayoutEffect } from 'react';
import {
  DarkOverlayChromeOptions,
  acquireDarkOverlayChrome,
} from '../utils/overlayChrome.js';

export function useDarkOverlayChrome(
  active: boolean,
  options: DarkOverlayChromeOptions = {}
): void {
  const mode = options.mode ?? 'scrim';
  const opacity = options.opacity;
  const color = options.color;

  useLayoutEffect(() => {
    if (!active) return;
    return acquireDarkOverlayChrome({ mode, opacity, color });
  }, [active, mode, opacity, color]);
}
