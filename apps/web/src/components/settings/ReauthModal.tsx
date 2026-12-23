import React, { useEffect, useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import { PasskeyService } from '../../services/PasskeyService.js';
import { useNativeModalDialog } from '../../interfaces/shared/useNativeModalDialog.js';

interface Props {
  isOpen: boolean;
  hasPasskeys: boolean;
  onClose: () => void;
  onVerified: () => void;
}

export const ReauthModal: React.FC<Props> = ({ isOpen, hasPasskeys, onClose, onVerified }) => {
  const dialogRef = useNativeModalDialog(isOpen, onClose);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setPassword('');
      setError('');
    }
  }, [isOpen]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setError('');
    setLoading(true);
    try {
      await PasskeyService.reauthWithPassword(password);
      onVerified();
    } catch (err) {
      setError((err as Error).message || 'Contraseña incorrecta.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasskeyReauth = async () => {
    setError('');
    setLoading(true);
    try {
      await PasskeyService.reauthWithPasskey();
      onVerified();
    } catch (err) {
      if (PasskeyService.isUserCancellationError(err)) return;
      setError((err as Error).message || 'No se pudo verificar tu Passkey.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="reauth-modal-title"
      className="w-full max-w-sm bg-dark-bg border-2 border-dark-border shadow-pixel p-5 font-mono text-white backdrop:bg-black/70"
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <h1 id="reauth-modal-title" className="text-sm font-bold text-white">
          Confirma tu identidad
        </h1>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar confirmación"
          className="text-dark-muted hover:text-white p-1 -mt-1 -mr-1 min-w-[32px] min-h-[32px] flex items-center justify-center"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      <p className="text-xs text-dark-muted font-sans leading-relaxed mb-4">
        Por seguridad, confirma tu contraseña actual{hasPasskeys ? ' o una Passkey registrada' : ''} para continuar.
      </p>

      {error && (
        <div role="alert" className="p-2.5 mb-3 text-xs bg-red-950/40 border border-red-500/40 text-red-400 font-sans">
          {error}
        </div>
      )}

      <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-3">
        <div>
          <label htmlFor="reauth-password" className="block text-xs font-semibold text-dark-muted mb-1">
            Contraseña actual
          </label>
          <input
            id="reauth-password"
            name="current-password"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 py-2 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500 font-sans"
          />
        </div>
        <div className="flex gap-2 justify-end mt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="min-h-[44px] px-3 text-xs text-dark-muted hover:text-white"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading || !password}
            className="min-h-[44px] px-4 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-black font-bold text-xs uppercase tracking-wider pixel-button"
          >
            {loading ? 'Verificando...' : 'Confirmar'}
          </button>
        </div>
      </form>

      {hasPasskeys && PasskeyService.isSupported() && (
        <div className="mt-4 pt-3 border-t border-dark-border">
          <button
            type="button"
            onClick={handlePasskeyReauth}
            disabled={loading}
            className="w-full min-h-[44px] py-2 px-3 flex items-center justify-center gap-2 bg-dark-card hover:border-brand-500 border border-dark-border text-xs font-semibold text-white transition-colors"
          >
            <KeyRound className="w-4 h-4 text-brand-400" aria-hidden="true" />
            Verificar con Passkey existente
          </button>
        </div>
      )}
    </dialog>
  );
};
