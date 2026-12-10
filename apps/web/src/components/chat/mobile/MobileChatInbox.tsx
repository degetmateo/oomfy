import React from 'react';
import { MessageSquare, Plus } from 'lucide-react';
import { MobileDrawerTrigger } from '../../layout/MobileDrawerTrigger.js';
import { ChatListItem } from '../ChatListItem.js';

interface Props {
  chats: any[];
  isLoading: boolean;
  selectedChatId: string | null;
  typingChats?: Record<string, string>;
  getOtherParticipant: (chat: any) => any;
  onSelectChat: (chatId: string) => void;
  onOpenNewChat: () => void;
}

export const MobileChatInbox: React.FC<Props> = ({
  chats,
  isLoading,
  selectedChatId,
  typingChats,
  getOtherParticipant,
  onSelectChat,
  onOpenNewChat,
}) => (
  <div data-mobile-chat-inbox="true" className="flex flex-col w-full h-full bg-dark-bg overflow-hidden font-mono">
    <header className="sticky top-0 z-20 bg-dark-bg border-b border-dark-border px-4 pb-3 safe-top-header flex items-center gap-3 select-none flex-shrink-0">
      <MobileDrawerTrigger />
      <div className="flex-1 min-w-0">
        <h1 className="text-lg font-bold tracking-tight text-white truncate">Mensajes</h1>
      </div>
      <button
        type="button"
        onClick={onOpenNewChat}
        className="flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 text-xs font-bold border border-brand-500 text-brand-400 hover:bg-brand-500 hover:text-black transition-colors pixel-button flex-shrink-0"
      >
        <Plus className="w-4 h-4" aria-hidden="true" />
        <span>Nuevo</span>
      </button>
    </header>

    <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))]">
      {isLoading ? (
        <div className="p-8 text-center text-xs text-dark-muted">Cargando conversaciones...</div>
      ) : chats.length > 0 ? (
        chats.map((chat) => {
          const key = chat.id?.toLowerCase();
          const isSelected = Boolean(selectedChatId && key === selectedChatId.toLowerCase());
          return (
            <ChatListItem
              key={chat.id}
              chatId={chat.id}
              initialChat={chat}
              isSelected={isSelected}
              typingOverride={key ? typingChats?.[key] : undefined}
              getOtherParticipant={getOtherParticipant}
              onSelectChat={onSelectChat}
            />
          );
        })
      ) : (
        <div className="p-8 text-center text-xs text-dark-muted flex flex-col items-center gap-2">
          <MessageSquare className="w-8 h-8 opacity-40 text-brand-400" aria-hidden="true" />
          <p className="font-bold text-white">No tienes conversaciones.</p>
          <button
            type="button"
            onClick={onOpenNewChat}
            className="mt-2 min-h-[44px] px-4 py-2 border border-brand-500 text-brand-400 hover:bg-brand-500 hover:text-black font-bold text-xs pixel-button"
          >
            Iniciar chat
          </button>
        </div>
      )}
    </div>
  </div>
);
