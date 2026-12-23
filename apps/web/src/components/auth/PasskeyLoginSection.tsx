import React, { useEffect, useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { PasskeyAuthResponse, PasskeyService } from '../../services/PasskeyService.js';

interface Props {
  disabled?: boolean;
  onSuccess: (res: PasskeyAuthResponse) => Promise<void> | void;
  onError: (message: string) => void;
}

export const PasskeyLoginSection: React.FC<Props> = ({ disabled, onSuccess, onError }) => {
  const [supported] = useState(() => PasskeyService.isSupported());
  const [loading, setLoading] = useState(false);
  const mountedRef = useRef(true);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  const armAutofill = () => {
    void PasskeyService.startConditionalAutofill((authRes) => {
      if (mountedRef.current) return onSuccessRef.current(authRes);
    }).catch(() => {});
  };

  useEffect(() => {
    mountedRef.current = true;
    if (supported) armAutofill();
    return () => {
      mountedRef.current = false;
      PasskeyService.cancelPendingCeremony();
    };
  }, [supported]);

  if (!supported) return null;

  const handlePasskeyLogin = async () => {
    onError('');
    setLoading(true);
    try {
      const res = await PasskeyService.loginWithPasskey();
      await onSuccess(res);
    } catch (err) {
      if (PasskeyService.isUserCancellationError(err)) {
        if (mountedRef.current) armAutofill();
        return;
      }
      onError((err as Error).message || 'No se pudo iniciar sesión con Passkey.');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  };

  return (
    <div className="mt-4 flex flex-col gap-3">
      <div className="flex items-center gap-3 text-[11px] text-dark-muted uppercase tracking-wider" aria-hidden="true">
        <span className="h-px flex-1 bg-dark-border" />
        <span>o</span>
        <span className="h-px flex-1 bg-dark-border" />
      </div>
      <button
        type="button"
        onClick={handlePasskeyLogin}
        disabled={Boolean(disabled) || loading}
        className="w-full min-h-[44px] py-2.5 px-4 flex items-center justify-center gap-2 font-bold text-xs bg-dark-card hover:border-brand-500 border border-dark-border text-white uppercase tracking-wider transition-colors pixel-button disabled:opacity-50"
      >
        <KeyRound className="w-4 h-4 text-brand-400" aria-hidden="true" />
        {loading ? 'Verificando Passkey...' : 'Iniciar sesión con Passkey'}
      </button>
    </div>
  );
};
