import React, { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { PasskeyService } from '../../services/PasskeyService.js';

interface Props {
  onComplete: () => void;
  onDismiss: () => void;
}

export const PasskeyPromoCard: React.FC<Props> = ({ onComplete, onDismiss }) => {
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');

  const handleActivate = async () => {
    setError('');
    setInfo('');
    setLoading(true);
    try {
      await PasskeyService.registerNewPasskey({ promotion: true });
      setDone(true);
      setTimeout(() => onComplete(), 1200);
    } catch (err) {
      if (PasskeyService.isUserCancellationError(err)) {
        setInfo('Puedes activar tu Passkey cuando quieras desde Configuración → Seguridad.');
        return;
      }
      if (PasskeyService.isDuplicatePasskeyError(err)) {
        setDone(true);
        setTimeout(() => onComplete(), 1000);
        return;
      }
      setError((err as Error).message || 'No se pudo activar la Passkey.');
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div role="status" className="mt-5 p-4 bg-brand-500/10 border border-brand-500/40 text-brand-400 text-xs font-mono">
        ¡Passkey activada! Redirigiendo a tu feed...
      </div>
    );
  }

  return (
    <section
      aria-labelledby="passkey-promo-title"
      className="mt-6 w-full max-w-sm mx-auto p-5 bg-dark-card border-2 border-dark-border shadow-pixel text-left font-mono"
    >
      <div className="flex items-center gap-2 mb-2 text-brand-400">
        <KeyRound className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
        <h2 id="passkey-promo-title" className="text-sm font-bold text-white">
          ¿Quieres activar inicio rápido con Passkey?
        </h2>
      </div>
      <p className="text-xs text-dark-muted font-sans leading-relaxed mb-4">
        Es opcional. Inicia sesión más rápido con tu huella, rostro o PIN del dispositivo sin reemplazar tu contraseña.
      </p>
      {info && (
        <p role="status" className="mb-3 p-2.5 text-xs bg-dark-bg border border-dark-border text-dark-text font-sans">
          {info}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-3 p-2.5 text-xs bg-red-950/40 border border-red-500/40 text-red-400 font-sans">
          {error}
        </p>
      )}
      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          onClick={handleActivate}
          disabled={loading}
          className="flex-1 min-h-[44px] py-2 px-3 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-black font-bold text-xs uppercase tracking-wider pixel-button transition-colors"
        >
          {loading ? 'Activando...' : 'Activar Passkey'}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          disabled={loading}
          className="min-h-[44px] py-2 px-4 border border-dark-border bg-dark-bg hover:border-brand-500 text-dark-text text-xs font-semibold transition-colors"
        >
          Ahora no
        </button>
      </div>
    </section>
  );
};
