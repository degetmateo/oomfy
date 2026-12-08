import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Zap } from 'lucide-react';
import { PixelAvatar } from '../common/PixelAvatar.js';
import { ChatThread } from './ChatThread.js';
import { ViewActivityProvider } from '../../contexts/ViewActivityContext.js';
import { useChatModel } from '../../hooks/useChatModel.js';
import { useUserModel } from '../../hooks/useUserModel.js';
import { useStableNavigate } from '../../hooks/useStableNavigate.js';
import { ApiClient } from '../../services/api.js';
import { useToastStore } from '../../stores/toastStore.js';

interface Props {
  chatId: string;
  fallbackChat: any;
  currentUserId: string;
  isThreadActive: boolean;
  getOtherParticipant: (chat: any) => any;
  onBackToInbox: () => void;
}

const ChatThreadPaneBase: React.FC<Props> = ({
  chatId,
  fallbackChat,
  currentUserId,
  isThreadActive,
  getOtherParticipant,
  onBackToInbox,
}) => {
  const navigate = useStableNavigate();
  const paneRef = useRef<HTMLDivElement | null>(null);
  const chat = useChatModel(chatId) || fallbackChat;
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

  useLayoutEffect(() => {
    const el = paneRef.current;
    if (!el) return;
    if (!isThreadActive) {
      const focused = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
      if (focused && el.contains(focused) && typeof focused.blur === 'function') {
        focused.blur();
      }
    }
    (el as any).inert = !isThreadActive;
  }, [isThreadActive]);

  return (
    <div
      ref={paneRef}
      data-chat-thread-id={chat.id}
      aria-hidden={!isThreadActive}
      className={isThreadActive ? 'spa-chat-thread-active' : 'spa-chat-thread-inactive'}
    >
      <ViewActivityProvider isActive={isThreadActive} viewKey="/chats" isPersistent>
        <header className="sticky top-0 z-20 bg-dark-bg border-b border-dark-border px-3 sm:px-4 pb-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] flex items-center gap-3 select-none flex-shrink-0">
          <button
            type="button"
            onClick={onBackToInbox}
            className="md:hidden p-2 -ml-1.5 text-dark-muted hover:text-brand-400 hover:bg-dark-border/40 transition-colors rounded select-none flex-shrink-0"
            title="Volver"
            aria-label="Volver atrás"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <PixelAvatar
            onClick={() => navigate(`/${other.username}`)}
            src={other.icon_url}
            username={other.username}
            sizeClass="w-11 h-11 md:w-12 md:h-12 hover:cursor-pointer"
          />
          <div className="flex-1 min-w-0">
            <h2 className="text-base md:text-lg font-bold text-white truncate leading-tight">{other.name}</h2>
            <p className="text-xs md:text-sm text-dark-muted truncate leading-tight">@{other.username}</p>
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
                  : 'Enviar zumbido estilo Messenger'
            }
            aria-label={nudgeCooldown > 0 ? `Zumbido disponible en ${nudgeCooldown} segundos` : 'Enviar zumbido'}
            className="px-2.5 py-1.5 border border-dark-border bg-dark-card hover:border-brand-500 hover:text-brand-400 disabled:opacity-50 text-xs font-bold text-dark-text pixel-button flex items-center gap-1 transition-colors flex-shrink-0"
          >
            <Zap className="w-3.5 h-3.5 text-brand-400" aria-hidden="true" />
            <span className="hidden sm:inline">{nudgeCooldown > 0 ? `${nudgeCooldown}s` : 'Zumbido'}</span>
          </button>
        </header>
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          <ChatThread chat={chat} currentUserId={currentUserId} />
        </div>
      </ViewActivityProvider>
    </div>
  );
};

export const ChatThreadPane = React.memo(ChatThreadPaneBase);
