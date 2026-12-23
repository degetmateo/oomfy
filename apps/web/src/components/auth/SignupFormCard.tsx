import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { PublicSignupConfig, UsernameSchema } from '@oomfy/shared';
import { ApiClient } from '../../services/api.js';
import { PixelLogo } from '../icons/PixelLogo.js';
import { HoneypotField } from '../security/HoneypotField.js';
import { TurnstileWidget } from '../security/TurnstileWidget.js';
import { getTurnstileSiteKey, setRuntimeTurnstileSiteKey } from '../../config/turnstile.js';

export const SignupFormCard: React.FC<{ onSwitchToSignin?: () => void }> = ({ onSwitchToSignin }) => {
  const [searchParams] = useSearchParams();
  const [formData, setFormData] = useState({ email: '', username: '', name: '', password: '' });
  const [inviteCode, setInviteCode] = useState(() => (searchParams.get('invite') || '').trim());
  const [config, setConfig] = useState<PublicSignupConfig | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [siteKey, setSiteKey] = useState<string>(() => getTurnstileSiteKey());

  useEffect(() => {
    let active = true;
    ApiClient.get<{ success: boolean; data: PublicSignupConfig }>('/auth/signup-config')
      .then((res) => {
        if (active && res?.data) {
          setConfig(res.data);
          if (res.data.turnstile_site_key) {
            setRuntimeTurnstileSiteKey(res.data.turnstile_site_key);
            setSiteKey(res.data.turnstile_site_key);
          }
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const showInviteField = Boolean(config?.invite_only_signups || inviteCode.trim().length > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!acceptedTerms) { setError('Debes aceptar la Política de Privacidad y los Términos y Condiciones para registrarte.'); return; }
    const v = UsernameSchema.safeParse(formData.username);
    if (!v.success) { setError(v.error.issues[0]?.message || 'Usuario inválido.'); return; }
    setLoading(true);
    try {
      const payload: Record<string, any> = {
        ...formData,
        accepted_terms: true,
        website_url: honeypot,
        ...(turnstileToken ? { 'cf-turnstile-response': turnstileToken } : {}),
      };
      if (inviteCode.trim()) payload.invite_code = inviteCode.trim();
      await ApiClient.post(
        '/auth/signup',
        payload,
        turnstileToken ? { headers: { 'X-Turnstile-Token': turnstileToken } } : undefined
      );
      setSuccess(true);
    } catch (err) {
      setError((err as Error).message);
      setTurnstileToken('');
      setTurnstileResetKey((k) => k + 1);
    } finally { setLoading(false); }
  };

  return (
    <div className="w-full max-w-md p-6 bg-dark-bg border-2 border-dark-border shadow-pixel font-mono">
      <div className="flex justify-center mb-4"><PixelLogo /></div>
      <h1 className="text-xl font-bold text-center text-white mb-1">Únete a oomfy</h1>
      <p className="text-xs text-center text-dark-muted mb-5">Crea tu cuenta y empieza a interactuar</p>
      {config?.disable_signups && <div role="status" className="p-3 mb-4 text-xs bg-yellow-950/40 border border-yellow-500/40 text-yellow-300">El registro de nuevas cuentas está desactivado temporalmente.</div>}
      {success ? (
        <div role="status" className="p-4 bg-brand-500/10 border border-brand-500/30 text-brand-400 text-center text-xs leading-relaxed">
          ¡Cuenta creada exitosamente! Revisa tu correo electrónico para activar tu cuenta antes de iniciar sesión.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          {error && <div role="alert" className="p-3 text-xs font-semibold bg-red-950/40 border border-red-500/40 text-red-400">{error}</div>}
          <div>
            <label htmlFor="signup-name" className="block text-xs font-semibold text-dark-muted mb-1">Nombre</label>
            <input id="signup-name" name="name" type="text" autoComplete="name" enterKeyHint="next" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="w-full px-3 py-2 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500 font-sans" />
          </div>
          <div>
            <label htmlFor="signup-username" className="block text-xs font-semibold text-dark-muted mb-1">Nombre de Usuario (@)</label>
            <input id="signup-username" name="username" type="text" autoComplete="username" spellCheck={false} autoCapitalize="none" autoCorrect="off" enterKeyHint="next" required pattern="^[a-zA-Z0-9_]+$" title="Solo se permiten letras del alfabeto inglés, números y guiones bajos." value={formData.username} onChange={(e) => setFormData({ ...formData, username: e.target.value })} className="w-full px-3 py-2 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500 font-sans" />
          </div>
          <div>
            <label htmlFor="signup-email" className="block text-xs font-semibold text-dark-muted mb-1">Correo Electrónico</label>
            <input id="signup-email" name="email" type="email" inputMode="email" autoComplete="email" spellCheck={false} autoCapitalize="none" autoCorrect="off" enterKeyHint="next" required value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} className="w-full px-3 py-2 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500 font-sans" />
          </div>
          <div>
            <label htmlFor="signup-password" className="block text-xs font-semibold text-dark-muted mb-1">Contraseña</label>
            <div className="relative flex items-center">
              <input id="signup-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" enterKeyHint={showInviteField ? 'next' : 'done'} required minLength={8} value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} className="w-full px-3 py-2 pr-9 bg-dark-card border border-dark-border text-xs text-white focus:outline-none focus:border-brand-500 font-sans" />
              <button type="button" onClick={() => setShowPassword(!showPassword)} aria-pressed={showPassword} aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'} className="absolute right-2.5 text-dark-muted hover:text-white p-0.5">{showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}</button>
            </div>
          </div>
          {showInviteField && (
            <div>
              <label htmlFor="signup-invite-code" className="block text-xs font-semibold text-brand-400 mb-1">Código de invitación {config?.invite_only_signups ? '(Requerido)' : '(Opcional)'}</label>
              <input id="signup-invite-code" name="invite_code" type="text" autoComplete="off" spellCheck={false} autoCapitalize="characters" autoCorrect="off" enterKeyHint="done" required={Boolean(config?.invite_only_signups)} value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} placeholder="OOMFY-XXXXXX" className="w-full px-3 py-2 bg-dark-card border border-dark-border text-xs text-white uppercase tracking-wider focus:outline-none focus:border-brand-500 font-mono" />
            </div>
          )}
          <label htmlFor="signup-terms" className="flex items-start gap-2.5 text-[11px] text-dark-text font-sans cursor-pointer select-none mt-1 leading-relaxed">
            <input id="signup-terms" name="accepted_terms" type="checkbox" required checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} className="mt-0.5 accent-brand-500 w-4 h-4 flex-shrink-0 cursor-pointer" />
            <span>Acepto los <Link to="/terms" className="text-brand-400 font-bold hover:underline">Términos y Condiciones</Link> y la <Link to="/privacy" className="text-brand-400 font-bold hover:underline">Política de Privacidad</Link> de Oomfy.</span>
          </label>
          <HoneypotField value={honeypot} onChange={setHoneypot} />
          <TurnstileWidget
            siteKey={siteKey}
            resetKey={turnstileResetKey}
            onVerify={setTurnstileToken}
            onExpire={() => setTurnstileToken('')}
          />
          <button type="submit" disabled={loading || !acceptedTerms || Boolean(config?.disable_signups)} className="w-full py-2.5 mt-1 font-bold text-xs bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-black uppercase tracking-wider transition-colors pixel-button">{loading ? 'Creando cuenta...' : 'Registrarse'}</button>
        </form>
      )}
      <p className="text-xs text-center text-dark-muted mt-6">
        ¿Ya tienes una cuenta? {onSwitchToSignin ? <button type="button" onClick={onSwitchToSignin} className="text-brand-400 font-bold hover:underline">Inicia sesión</button> : <Link to="/signin" className="text-brand-400 font-bold hover:underline">Inicia sesión</Link>}
      </p>
    </div>
  );
};
