import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { LIMITS, SystemSettings } from '@oomfy/shared';
import { AdminSettingToggle } from './AdminSettingToggle.js';
import { ApiClient } from '../../services/api.js';
import { useDialogStore } from '../../stores/dialogStore.js';

interface Props {
  settings: SystemSettings;
  onToggle: (key: keyof SystemSettings) => void;
  onUpdate: (partial: Partial<SystemSettings>) => void;
}

export const AdminInviteSettingsSection: React.FC<Props> = ({ settings, onToggle, onUpdate }) => {
  const dialog = useDialogStore();
  const [hours, setHours] = useState(String(settings.member_invite_cooldown_hours ?? 168));
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    setHours(String(settings.member_invite_cooldown_hours ?? 168));
  }, [settings.member_invite_cooldown_hours]);

  const handleSaveCooldown = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Math.max(LIMITS.INVITE_COOLDOWN_HOURS_MIN, Math.min(LIMITS.INVITE_COOLDOWN_HOURS_MAX, Number(hours) || 168));
    onUpdate({ member_invite_cooldown_hours: parsed });
  };

  const handleGlobalReset = async () => {
    const ok = await dialog.confirm({
      title: 'Resetear cooldown global',
      message: '¿Permitir que todos los miembros puedan volver a generar un código de invitación inmediatamente?',
      confirmText: 'Resetear todos',
    });
    if (!ok) return;
    setResetting(true);
    try {
      const res = await ApiClient.post<any>('/admin/invites/cooldown/reset', {});
      dialog.alert(res.message || 'Cooldown global reseteado.', 'Éxito');
    } catch (err: any) {
      dialog.alert(err.message || 'No se pudo resetear el cooldown.', 'Error');
    } finally {
      setResetting(false);
    }
  };

  return (
    <>
      <AdminSettingToggle
        title="Registro solo por invitación"
        desc="Exige un código de invitación válido en el formulario de registro."
        isEnabled={Boolean(settings.invite_only_signups)}
        onToggle={() => onToggle('invite_only_signups')}
      />
      <AdminSettingToggle
        title="Permitir invitaciones de miembros"
        desc="Habilita a los usuarios regulares a generar sus propios códigos de invitación."
        isEnabled={Boolean(settings.allow_member_invites)}
        onToggle={() => onToggle('allow_member_invites')}
      />
      <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <label htmlFor="admin-invite-cooldown-hours" className="text-xs font-bold text-white block">
            Cooldown entre invitaciones (horas)
          </label>
          <p className="text-[11px] text-dark-muted mt-0.5">Por defecto 168 horas (1 código por semana).</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <form onSubmit={handleSaveCooldown} className="flex items-center gap-1.5">
            <input
              id="admin-invite-cooldown-hours"
              type="number"
              min={LIMITS.INVITE_COOLDOWN_HOURS_MIN}
              max={LIMITS.INVITE_COOLDOWN_HOURS_MAX}
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              className="w-20 bg-dark-card border border-dark-border px-2 py-1 text-xs text-white"
            />
            <button type="submit" className="px-3 py-1 bg-brand-500 hover:bg-brand-400 text-black font-bold text-xs">
              Guardar
            </button>
          </form>
          <button
            type="button"
            onClick={handleGlobalReset}
            disabled={resetting}
            className="px-2.5 py-1 border border-dark-border hover:border-brand-500 text-brand-400 text-xs flex items-center gap-1"
          >
            <RefreshCw className={`w-3 h-3 ${resetting ? 'animate-spin' : ''}`} />
            <span>Resetear cooldown global</span>
          </button>
        </div>
      </div>
    </>
  );
};
