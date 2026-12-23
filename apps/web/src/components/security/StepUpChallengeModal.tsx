import React, { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { useNativeModalDialog } from '../../interfaces/shared/useNativeModalDialog.js';
import { useDarkOverlayChrome } from '../../hooks/useDarkOverlayChrome.js';
import { useStepUpStore } from '../../stores/stepUpStore.js';
import { TurnstileWidget } from './TurnstileWidget.js';
import { getTurnstileSiteKey, setRuntimeTurnstileSiteKey } from '../../config/turnstile.js';
import { PublicSignupConfig } from '@oomfy/shared';
import { resolveApiBaseUrl } from '../../utils/apiBase.js';

export const StepUpChallengeModal: React.FC = () => {
  const { isOpen, error, resetKey, resolve, cancel } = useStepUpStore();
  const [siteKey, setSiteKey] = useState<string>(() => getTurnstileSiteKey());
  const dialogRef = useNativeModalDialog(isOpen, cancel);
  useDarkOverlayChrome(isOpen, { mode: 'scrim', opacity: 0.75 });

  useEffect(() => {
    if (!isOpen || siteKey) return;
    let active = true;
    fetch(`${resolveApiBaseUrl(false)}/auth/signup-config`, { headers: { Accept: 'application/json' } })
      .then((r) => r.json())
      .then((json: { data?: PublicSignupConfig }) => {
        const key = json?.data?.turnstile_site_key?.trim();
        if (active && key) {
          setRuntimeTurnstileSiteKey(key);
          setSiteKey(key);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [isOpen, siteKey]);

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="step-up-dialog-title"
      aria-describedby="step-up-dialog-desc"
      data-no-card-nav="true"
      data-no-swipe="true"
      className="p-0 bg-transparent border-0 max-w-sm w-[calc(100%-2rem)] backdrop:bg-black/75 font-mono open:flex open:items-center open:justify-center"
    >
      <div className="w-full bg-dark-bg border-2 border-dark-border shadow-pixel overflow-hidden">
        <div className="flex items-center justify-between p-3 border-b border-dark-border bg-dark-card/60">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-brand-400" aria-hidden="true" />
            <h1 id="step-up-dialog-title" className="font-bold text-xs text-white uppercase tracking-wider">
              Verificación de seguridad
            </h1>
          </div>
          <button
            type="button"
            onClick={cancel}
            aria-label="Cerrar verificación"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-dark-border text-dark-muted hover:text-white transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3">
          <p id="step-up-dialog-desc" className="text-xs text-dark-text font-sans leading-relaxed">
            Detectamos actividad inusual. Completa la verificación humana para continuar con tu acción.
          </p>

          {error && (
            <div role="alert" className="p-2.5 text-xs bg-red-950/40 border border-red-500/40 text-red-400 font-sans">
              {error}
            </div>
          )}

          <div className="py-2 flex justify-center min-h-[68px]">
            <TurnstileWidget
              siteKey={siteKey}
              resetKey={resetKey}
              onVerify={(token) => { if (token) resolve(token); }}
            />
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              autoFocus
              onClick={cancel}
              className="min-h-[44px] px-4 py-2 text-xs font-bold text-dark-text hover:text-white bg-dark-card border border-dark-border hover:border-dark-muted transition-colors pixel-button"
            >
              Cancelar
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
};
