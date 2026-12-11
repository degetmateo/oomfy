import React, { useEffect, useState } from 'react';
import { ArrowLeft, Zap } from 'lucide-react';
import { PixelAvatar } from '../../common/PixelAvatar.js';
import { useUserModel } from '../../../hooks/useUserModel.js';
import { useStableNavigate } from '../../../hooks/useStableNavigate.js';
import { ApiClient } from '../../../services/api.js';
import { useToastStore } from '../../../stores/toastStore.js';
import { blurActiveEditable } from '../../../utils/mobileViewportReset.js';

interface Props {
  chat: any;
  getOtherParticipant: (chat: any) => any;
  onBack: () => void;
}

export const MobileChatHeader: React.FC<Props> = ({ chat, getOtherParticipant, onBack }) => {
  const navigate = useStableNavigate();
  const rawOther = getOtherParticipant(chat);
  const liveOther = useUserModel(rawOther?.username);
  const other = liveOther
    ? { ...rawOther, name: liveOther.name, username: liveOther.username, icon_url: liveOther.icon_url }
    : rawOther;
  const [nudgeCooldown, setNudgeCooldown] = useState(0);
  const [isSendingNudge, setIsSendingNudge] = useState(false);

  useEffect(() => {
    if (nudgeCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setNudgeCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [nudgeCooldown > 0]);

  const handleSendNudge = async () => {
    if (isSendingNudge || nudgeCooldown > 0 || chat?.can_message === false) return;
    setIsSendingNudge(true);
    try {
      const res = await ApiClient.post<{ success: boolean; data?: { cooldownSeconds?: number } }>(`/chats/${chat.id}/nudge`);
      setNudgeCooldown(res.data?.cooldownSeconds ?? 15);
      useToastStore.getState().showToast(`⚡ Zumbido enviado a @${other.username}`);
    } catch (err: any) {
      useToastStore.getState().showToast(err?.message || 'No se pudo enviar el zumbido.', 'error');
    } finally {
      setIsSendingNudge(false);
    }
  };

  return (
    <header className="flex-shrink-0 bg-dark-bg border-b border-dark-border px-2 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] flex items-center gap-2 select-none z-20">
      <button
        type="button"
        onClick={onBack}
        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-dark-muted hover:text-brand-400 active:bg-dark-border/40 transition-colors rounded flex-shrink-0"
        title="Volver"
        aria-label="Volver atrás"
      >
        <ArrowLeft className="w-6 h-6" aria-hidden="true" />
      </button>
      <PixelAvatar
        onClick={() => {
          blurActiveEditable();
          navigate(`/${other.username}`);
        }}
        src={other.icon_url}
        username={other.username}
        sizeClass="w-10 h-10 hover:cursor-pointer flex-shrink-0"
      />
      <div className="flex-1 min-w-0">
        <h2 className="text-base font-bold text-white truncate leading-tight">{other.name}</h2>
        <p className="text-xs text-dark-muted truncate leading-tight">@{other.username}</p>
      </div>
      <button
        type="button"
        onClick={() => void handleSendNudge()}
        disabled={isSendingNudge || nudgeCooldown > 0 || chat?.can_message === false}
        title={
          chat?.can_message === false
            ? 'No puedes enviar zumbidos en este chat'
            : nudgeCooldown > 0
              ? `Espera ${nudgeCooldown}s para enviar otro zumbido`
              : 'Enviar zumbido'
        }
        aria-label={nudgeCooldown > 0 ? `Zumbido disponible en ${nudgeCooldown} segundos` : 'Enviar zumbido'}
        className="min-w-[44px] min-h-[44px] px-2.5 border border-dark-border bg-dark-card hover:border-brand-500 hover:text-brand-400 disabled:opacity-50 text-xs font-bold text-dark-text pixel-button flex items-center justify-center gap-1 transition-colors flex-shrink-0"
      >
        <Zap className="w-4 h-4 text-brand-400" aria-hidden="true" />
        {nudgeCooldown > 0 && <span>{nudgeCooldown}s</span>}
      </button>
    </header>
  );
};
