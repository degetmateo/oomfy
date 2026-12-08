import React, { useEffect, useState } from 'react';
import { ApiClient } from '../../services/api.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useDialogStore } from '../../stores/dialogStore.js';
import { useToastStore } from '../../stores/toastStore.js';
import { SettingsSwitchRow } from './SettingsSwitchRow.js';

export const PresenceSettingsSection: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const dialog = useDialogStore();
  const showToast = useToastStore((s) => s.showToast);

  const currentVal = user?.notify_followers_on_connect !== false;
  const [enabled, setEnabled] = useState(currentVal);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEnabled(currentVal);
  }, [currentVal]);

  const handleToggle = async (next: boolean) => {
    if (saving) return;
    const prev = enabled;
    setEnabled(next);
    setSaving(true);
    try {
      const res = await ApiClient.put<{ success: boolean; data: { notify_followers_on_connect: boolean } }>(
        '/settings/presence',
        { notify_followers_on_connect: next }
      );
      const confirmed = res.data?.notify_followers_on_connect ?? next;
      setEnabled(confirmed);
      if (user) {
        setUser({ ...user, notify_followers_on_connect: confirmed });
      }
      showToast(
        confirmed
          ? 'Avisarás a tus seguidores al conectarte.'
          : 'Ya no se notificará a tus seguidores cuando te conectes.'
      );
    } catch (err) {
      setEnabled(prev);
      await dialog.alert((err as Error).message || 'No se pudo actualizar la preferencia de conexión.', 'Error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pt-5 border-t border-dark-border flex flex-col gap-3">
      <h3 className="text-sm font-bold text-white">Avisos de conexión</h3>
      <div className="border border-dark-border bg-dark-card/40 p-4">
        <SettingsSwitchRow
          label="Notificar a mis seguidores al conectarme"
          description="Avisa a tus seguidores conectados cuando entras a oomfy o vuelves tras estar ausente, y te muestra en su lista de conectados."
          checked={enabled}
          disabled={saving}
          onChange={(next) => void handleToggle(next)}
        />
      </div>
    </div>
  );
};
