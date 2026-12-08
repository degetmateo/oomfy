import React, { useEffect, useState } from 'react';
import { Globe, Lock, Users, type LucideIcon } from 'lucide-react';
import { ChatPrivacy } from '@oomfy/shared';
import { ApiClient } from '../../services/api.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useDialogStore } from '../../stores/dialogStore.js';
import { useToastStore } from '../../stores/toastStore.js';
import { useQueryClient } from '@tanstack/react-query';
import { PresenceSettingsSection } from './PresenceSettingsSection.js';

const CHAT_PRIVACY_OPTIONS: {
  value: ChatPrivacy;
  label: string;
  description: string;
  icon: LucideIcon;
}[] = [
  {
    value: 'everyone',
    label: 'Cualquiera',
    description: 'Cualquier usuario que no hayas bloqueado puede abrir un chat contigo y enviarte mensajes.',
    icon: Globe,
  },
  {
    value: 'following',
    label: 'Usuarios que sigo',
    description: 'Solo las cuentas a las que sigues pueden abrirte un chat nuevo o enviarte mensajes.',
    icon: Users,
  },
  {
    value: 'none',
    label: 'Nadie',
    description: 'Nadie podrá abrirte chats nuevos ni enviarte mensajes. Tu historial previo seguirá visible.',
    icon: Lock,
  },
];

export const ChatsPrivacySettingsTab: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const dialog = useDialogStore();
  const showToast = useToastStore((s) => s.showToast);
  const queryClient = useQueryClient();

  const currentPolicy: ChatPrivacy = user?.chat_privacy || 'everyone';
  const [selected, setSelected] = useState<ChatPrivacy>(currentPolicy);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSelected(currentPolicy);
  }, [currentPolicy]);

  const handleSelect = async (nextPolicy: ChatPrivacy) => {
    if (saving || nextPolicy === selected) return;
    const prevPolicy = selected;
    setSelected(nextPolicy);
    setSaving(true);
    try {
      const res = await ApiClient.put<{ success: boolean; data: { chat_privacy: ChatPrivacy } }>(
        '/settings/chat-privacy',
        { chat_privacy: nextPolicy }
      );
      const confirmed = res.data?.chat_privacy || nextPolicy;
      setSelected(confirmed);
      if (user) {
        setUser({ ...user, chat_privacy: confirmed });
      }
      queryClient.invalidateQueries({ queryKey: ['chats'] });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      showToast('Privacidad de chats actualizada.');
    } catch (err) {
      setSelected(prevPolicy);
      await dialog.alert((err as Error).message || 'No se pudo actualizar la privacidad de chats.', 'Error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 font-mono">
      <div>
        <h2 className="text-sm font-bold text-white mb-1">Mensajes privados y chats</h2>
        <p className="text-xs text-dark-muted font-sans leading-relaxed">
          Elige quién puede abrir una conversación privada contigo y enviarte mensajes nuevos, incluso en chats que ya existían antes.
        </p>
      </div>

      <fieldset disabled={saving} className="flex flex-col gap-2.5">
        <legend className="text-xs font-bold uppercase tracking-wider text-dark-muted mb-2">
          ¿Quién puede abrirte un chat y enviarte mensajes?
        </legend>
        {CHAT_PRIVACY_OPTIONS.map((option) => {
          const Icon = option.icon;
          const isChecked = selected === option.value;
          return (
            <label
              key={option.value}
              className={`flex items-start gap-3 p-3.5 border transition-colors cursor-pointer ${
                isChecked
                  ? 'border-brand-500 bg-brand-500/10'
                  : 'border-dark-border bg-dark-card/40 hover:border-brand-500/50 hover:bg-dark-card'
              } ${saving ? 'opacity-70 cursor-wait' : ''}`}
            >
              <input
                type="radio"
                name="chat-privacy-policy"
                value={option.value}
                checked={isChecked}
                onChange={() => void handleSelect(option.value)}
                className="mt-0.5 accent-brand-500"
              />
              <Icon
                className={`w-4 h-4 mt-0.5 flex-shrink-0 ${isChecked ? 'text-brand-400' : 'text-dark-muted'}`}
                aria-hidden={true}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">{option.label}</span>
                  {isChecked && (
                    <span className="text-[10px] font-bold uppercase text-brand-400">Activo</span>
                  )}
                </div>
                <p className="text-xs text-dark-muted font-sans leading-relaxed mt-1">{option.description}</p>
              </div>
            </label>
          );
        })}
      </fieldset>

      <PresenceSettingsSection />
    </div>
  );
};
