import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KeyRound, Trash2 } from 'lucide-react';
import { AUTH_ERROR_CODES, type PasskeySummary } from '@oomfy/shared';
import { PasskeyService } from '../../services/PasskeyService.js';
import { useDialogStore } from '../../stores/dialogStore.js';
import { ReauthModal } from './ReauthModal.js';

function formatDate(iso: string | null): string {
  if (!iso) return 'Nunca';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-ES', { year: 'numeric', month: 'short', day: 'numeric' });
}

export const PasskeySettingsSection: React.FC = () => {
  const [supported] = useState(() => PasskeyService.isSupported());
  const dialog = useDialogStore();
  const [passkeys, setPasskeys] = useState<PasskeySummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [working, setWorking] = useState(false);
  const [deviceName, setDeviceName] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [reauthOpen, setReauthOpen] = useState(false);
  const pendingActionRef = useRef<(() => Promise<void>) | null>(null);

  const loadPasskeys = useCallback(async () => {
    if (!supported) return;
    setLoadingList(true);
    try {
      const data = await PasskeyService.listPasskeys();
      setPasskeys(data.passkeys);
      void PasskeyService.syncAcceptedCredentials(data.rpId, data.userId, data.passkeys);
    } catch (err) {
      setErrorMsg((err as Error).message || 'No se pudieron cargar tus Passkeys.');
    } finally {
      setLoadingList(false);
    }
  }, [supported]);

  useEffect(() => {
    void loadPasskeys();
  }, [loadPasskeys]);

  if (!supported) return null;

  const isReauthError = (err: unknown): boolean =>
    Boolean(err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === AUTH_ERROR_CODES.REQUIRE_REAUTH);

  const runRegister = async () => {
    setErrorMsg('');
    setStatusMsg('');
    setWorking(true);
    try {
      const created = await PasskeyService.registerNewPasskey({ name: deviceName.trim() || undefined });
      setDeviceName('');
      setPasskeys((prev) => [created, ...prev]);
      setStatusMsg('Passkey activada correctamente en tu cuenta.');
    } catch (err) {
      if (isReauthError(err)) {
        pendingActionRef.current = runRegister;
        setReauthOpen(true);
        return;
      }
      if (PasskeyService.isUserCancellationError(err)) return;
      if (PasskeyService.isDuplicatePasskeyError(err)) {
        setStatusMsg('Ya existe una Passkey registrada en este dispositivo para tu cuenta.');
        return;
      }
      setErrorMsg((err as Error).message || 'No se pudo activar la Passkey.');
    } finally {
      setWorking(false);
    }
  };

  const runDelete = async (id: string) => {
    setErrorMsg('');
    setStatusMsg('');
    setWorking(true);
    try {
      await PasskeyService.deletePasskey(id);
      setStatusMsg('Passkey eliminada correctamente.');
      await loadPasskeys();
    } catch (err) {
      if (isReauthError(err)) {
        pendingActionRef.current = () => runDelete(id);
        setReauthOpen(true);
        return;
      }
      setErrorMsg((err as Error).message || 'No se pudo eliminar la Passkey.');
    } finally {
      setWorking(false);
    }
  };

  const handleDeleteClick = async (pk: PasskeySummary) => {
    const label = pk.name || 'Passkey sin nombre';
    const ok = await dialog.confirm({
      title: 'Eliminar Passkey',
      message: `¿Seguro que deseas eliminar "${label}"? Seguirás pudiendo entrar con tu contraseña.`,
      confirmText: 'Eliminar',
      cancelText: 'Cancelar',
    });
    if (ok) await runDelete(pk.id);
  };

  const handleReauthVerified = () => {
    setReauthOpen(false);
    const next = pendingActionRef.current;
    pendingActionRef.current = null;
    if (next) void next();
  };

  return (
    <section aria-labelledby="passkeys-section-title" className="border-t border-dark-border pt-6 mt-6 flex flex-col gap-4">
      <div>
        <h3 id="passkeys-section-title" className="text-sm font-bold text-white mb-1 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-brand-400" aria-hidden="true" />
          Passkeys
        </h3>
        <p className="text-xs text-dark-muted font-sans leading-relaxed">
          Opcional. Inicia sesión con biometría, PIN o llave de seguridad sin reemplazar tu contraseña.
        </p>
      </div>

      {statusMsg && <div role="status" className="p-2.5 text-xs bg-brand-500/10 border border-brand-500/30 text-brand-400 font-sans">{statusMsg}</div>}
      {errorMsg && <div role="alert" className="p-2.5 text-xs bg-red-950/40 border border-red-500/40 text-red-400 font-sans">{errorMsg}</div>}

      <div className="flex flex-col sm:flex-row gap-2">
        <label htmlFor="passkey-device-name" className="sr-only">Nombre del dispositivo</label>
        <input
          id="passkey-device-name"
          type="text"
          maxLength={64}
          value={deviceName}
          onChange={(e) => setDeviceName(e.target.value)}
          placeholder="Ej: MacBook Pro, Celular (opcional)"
          className="flex-1 min-h-[44px] px-3 py-2 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500 font-sans"
        />
        <button
          type="button"
          onClick={() => void runRegister()}
          disabled={working}
          className="min-h-[44px] py-2 px-4 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-black font-bold text-xs uppercase tracking-wider pixel-button whitespace-nowrap"
        >
          {working ? 'Procesando...' : 'Activar nueva Passkey'}
        </button>
      </div>

      {loadingList ? (
        <p role="status" className="text-xs text-dark-muted font-sans">Cargando Passkeys...</p>
      ) : passkeys.length === 0 ? (
        <p className="text-xs text-dark-muted font-sans p-3 bg-dark-card border border-dark-border">
          Aún no tienes Passkeys registradas.
        </p>
      ) : (
        <ul role="list" className="flex flex-col gap-2">
          {passkeys.map((pk) => (
            <li key={pk.id} className="p-3 bg-dark-card border border-dark-border flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">{pk.name || 'Passkey sin nombre'}</p>
                <p className="text-[11px] text-dark-muted font-sans mt-0.5">
                  {pk.device_type === 'multiDevice' ? 'Sincronizada' : 'Este dispositivo'}
                  {pk.backed_up ? ' · Respaldada' : ''}
                  {` · Creada: ${formatDate(pk.created_at)}`}
                  {` · Último uso: ${formatDate(pk.last_used_at)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleDeleteClick(pk)}
                disabled={working}
                aria-label={`Eliminar ${pk.name || 'Passkey sin nombre'}`}
                className="min-w-[44px] min-h-[44px] px-3 flex items-center justify-center gap-1.5 text-xs text-red-400 hover:bg-red-950/30 border border-transparent hover:border-red-500/30 disabled:opacity-50 transition-colors"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Eliminar</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <ReauthModal
        isOpen={reauthOpen}
        hasPasskeys={passkeys.length > 0}
        onClose={() => { setReauthOpen(false); pendingActionRef.current = null; }}
        onVerified={handleReauthVerified}
      />
    </section>
  );
};
