import React, { useEffect, useRef, useState } from 'react';
import { getTurnstileSiteKey, loadTurnstileScript } from '../../config/turnstile.js';
import { useThemeStore } from '../../stores/themeStore.js';

export interface TurnstileWidgetProps {
  siteKey?: string | null;
  resetKey?: number;
  onVerify: (token: string) => void;
  onExpire?: () => void;
  onError?: () => void;
  className?: string;
}

export const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({
  siteKey,
  resetKey = 0,
  onVerify,
  onExpire,
  onError,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onVerify, onExpire, onError });
  callbacksRef.current = { onVerify, onExpire, onError };

  const themeMode = useThemeStore((s) => s.mode);
  const resolvedSiteKey = (siteKey || getTurnstileSiteKey()).trim();
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  useEffect(() => {
    if (!resolvedSiteKey || !containerRef.current) return;
    let active = true;
    setStatus('loading');

    loadTurnstileScript().then((loaded) => {
      if (!active || !containerRef.current) return;
      if (!loaded || !window.turnstile) {
        setStatus('error');
        callbacksRef.current.onError?.();
        return;
      }

      if (widgetIdRef.current) {
        try { window.turnstile.remove(widgetIdRef.current); } catch {}
        widgetIdRef.current = null;
      }

      try {
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: resolvedSiteKey,
          theme: themeMode === 'light' ? 'light' : 'dark',
          callback: (token: string) => callbacksRef.current.onVerify(token),
          'expired-callback': () => {
            callbacksRef.current.onVerify('');
            callbacksRef.current.onExpire?.();
          },
          'error-callback': () => {
            callbacksRef.current.onVerify('');
            setStatus('error');
            callbacksRef.current.onError?.();
          },
        });
        setStatus('ready');
      } catch {
        setStatus('error');
        callbacksRef.current.onError?.();
      }
    });

    return () => {
      active = false;
      if (widgetIdRef.current && window.turnstile) {
        try { window.turnstile.remove(widgetIdRef.current); } catch {}
        widgetIdRef.current = null;
      }
    };
  }, [resolvedSiteKey, themeMode]);

  useEffect(() => {
    if (resetKey > 0 && widgetIdRef.current && window.turnstile) {
      try { window.turnstile.reset(widgetIdRef.current); } catch {}
    }
  }, [resetKey]);

  if (!resolvedSiteKey) return null;

  return (
    <div className={`flex flex-col items-center gap-1.5 ${className}`}>
      <div ref={containerRef} data-testid="turnstile-widget-container" />
      {status === 'loading' && (
        <p role="status" className="text-[11px] text-dark-muted font-mono">
          Cargando verificación de seguridad...
        </p>
      )}
      {status === 'error' && (
        <p role="alert" className="text-[11px] text-red-400 font-mono">
          No se pudo cargar la verificación humana. Recarga la página.
        </p>
      )}
    </div>
  );
};
