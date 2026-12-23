import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { SECURITY_ERROR_CODES } from '@oomfy/shared';
import { ApiClient } from '../../services/api.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useDialogStore } from '../../stores/dialogStore.js';
import { PixelLogo } from '../icons/PixelLogo.js';
import { PushNotificationService } from '../../services/PushNotificationService.js';
import { PasswordRecoveryModal } from './PasswordRecoveryModal.js';
import { PasskeyLoginSection } from './PasskeyLoginSection.js';
import { TurnstileWidget } from '../security/TurnstileWidget.js';
import { useTurnstileConfig } from '../../hooks/useTurnstileConfig.js';

interface Props {
  onSwitchToSignup?: () => void;
  isDedicatedPage?: boolean;
}

export const SigninFormCard: React.FC<Props> = ({ onSwitchToSignup, isDedicatedPage = false }) => {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState<'none' | 'password' | 'username'>('none');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [requireChallenge, setRequireChallenge] = useState(false);
  const { siteKey } = useTurnstileConfig();

  const completeAuthSession = async (res: { user: any; accessToken: string; refreshToken?: string }) => {
    setAuth(res.user, res.accessToken, res.refreshToken);
    let isStandalone = Boolean((navigator as any)?.standalone);
    try { if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') isStandalone ||= window.matchMedia('(display-mode: standalone)').matches; } catch {}
    if (PushNotificationService.isPermissionGranted()) await PushNotificationService.syncSubscription().catch(() => {});
    navigate('/');
    if (res.user?.terms_accepted === false) return;
    if (!isStandalone) {
      const wantInstall = await useDialogStore.getState().confirm({ title: 'Instalar oomfy', message: '¿Sabías que podés instalar oomfy en tu dispositivo para acceder más rápido y recibir notificaciones?', confirmText: 'Ver instrucciones', cancelText: 'Más tarde' });
      if (wantInstall) navigate('/settings?tab=app');
    } else if (!PushNotificationService.isPermissionGranted()) {
      const wantPush = await useDialogStore.getState().confirm({ title: 'Notificaciones Push', message: 'oomfy está instalada en tu dispositivo, pero aún no tienes las notificaciones activadas. ¿Deseas activarlas?', confirmText: 'Activar notificaciones', cancelText: 'Más tarde' });
      if (wantPush) navigate('/settings?tab=app');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const payload = { username, password, ...(turnstileToken ? { 'cf-turnstile-response': turnstileToken } : {}) };
      const res = await ApiClient.post<any>(
        '/auth/signin',
        payload,
        turnstileToken ? { headers: { 'X-Turnstile-Token': turnstileToken } } : undefined
      );
      await completeAuthSession(res);
    } catch (err) {
      const httpErr = err as Error & { code?: string };
      if (httpErr.code === SECURITY_ERROR_CODES.REQUIRE_TURNSTILE) setRequireChallenge(true);
      setTurnstileToken('');
      setTurnstileResetKey((k) => k + 1);
      setError(httpErr.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md p-6 bg-dark-bg border-2 border-dark-border shadow-pixel relative font-mono">
      <div className="flex justify-center mb-4"><PixelLogo /></div>
      <h1 id="signin-heading" className="text-xl font-bold text-center text-white mb-1">Iniciar sesión en oomfy</h1>
      <p className="text-xs text-center text-dark-muted mb-6">Ingresa tus credenciales para acceder</p>
      {error && <div role="alert" className="p-3 mb-4 text-xs font-semibold bg-red-950/40 border border-red-500/40 text-red-400">{error}</div>}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div>
          <label htmlFor="signin-username" className="block text-xs font-semibold text-dark-muted mb-1">Usuario o Correo</label>
          <input id="signin-username" name="username" type="text" autoComplete="username webauthn" autoFocus={Boolean(isDedicatedPage)} aria-describedby={isDedicatedPage ? 'signin-heading' : undefined} spellCheck={false} autoCapitalize="none" autoCorrect="off" enterKeyHint="next" required value={username} onChange={(e) => setUsername(e.target.value)} className="w-full px-3 py-2 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500 font-sans" />
        </div>
        <div>
          <label htmlFor="signin-password" className="block text-xs font-semibold text-dark-muted mb-1">Contraseña</label>
          <div className="relative flex items-center">
            <input id="signin-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" enterKeyHint="done" required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3 py-2 pr-9 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500 font-sans" />
            <button type="button" onClick={() => setShowPassword(!showPassword)} aria-pressed={showPassword} aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'} className="absolute right-2.5 text-dark-muted hover:text-white p-0.5" title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}>
              {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
        <div className="flex justify-between items-center text-xs mt-1">
          <button type="button" onClick={() => setRecoveryMode('password')} className="text-brand-400 hover:underline">¿Olvidaste tu contraseña?</button>
          <button type="button" onClick={() => setRecoveryMode('username')} className="text-dark-muted hover:text-white hover:underline">¿Olvidaste tu usuario?</button>
        </div>
        {(Boolean(siteKey) || requireChallenge) && (
          <TurnstileWidget
            siteKey={siteKey}
            resetKey={turnstileResetKey}
            onVerify={setTurnstileToken}
            onExpire={() => setTurnstileToken('')}
          />
        )}
        <button type="submit" disabled={loading} className="w-full min-h-[44px] py-2.5 mt-2 font-bold text-xs bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-black uppercase tracking-wider transition-colors pixel-button">
          {loading ? 'Iniciando sesión...' : 'Iniciar sesión'}
        </button>
      </form>
      <PasskeyLoginSection
        disabled={loading}
        onSuccess={completeAuthSession}
        onError={setError}
      />
      <p className="text-xs text-center text-dark-muted mt-6">
        ¿Aún no tienes cuenta?{' '}
        {onSwitchToSignup ? (
          <button type="button" onClick={onSwitchToSignup} className="text-brand-400 font-bold hover:underline">Regístrate aquí</button>
        ) : (
          <Link to="/signup" className="text-brand-400 font-bold hover:underline">Regístrate aquí</Link>
        )}
      </p>
      <div className="flex align-center justify-center gap-4 mt-3 text-[11px] text-dark-muted">
        <Link to="/terms" className="hover:text-brand-400 hover:underline text-center">Términos y Condiciones</Link>
        <span>•</span>
        <Link to="/privacy" className="hover:text-brand-400 hover:underline text-center">Política de Privacidad</Link>
      </div>
      <PasswordRecoveryModal mode={recoveryMode} onClose={() => setRecoveryMode('none')} />
    </div>
  );
};
