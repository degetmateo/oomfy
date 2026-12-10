import React from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { ViewActivityProvider } from '../../../contexts/ViewActivityContext.js';
import { useChatsController } from '../../../hooks/useChatsController.js';
import { StartChatModal } from '../StartChatModal.js';
import { MobileChatInbox } from './MobileChatInbox.js';
import { MobileChatRoom } from './MobileChatRoom.js';

export const MobileChatsView: React.FC = () => {
  const {
    user,
    isViewActive,
    chats,
    isLoading,
    typingChats,
    selectedChatId,
    selectedChat,
    isStartOpen,
    openStartModal,
    closeStartModal,
    handleSelectChat,
    handleBackToInbox,
    getOtherParticipant,
  } = useChatsController({ isMobile: true });

  return (
    <div data-chat-interface="mobile" className="flex flex-1 w-full h-full overflow-hidden font-mono bg-dark-bg">
      {!selectedChatId && (
        <>
          <MobileChatInbox
            chats={chats}
            isLoading={isLoading}
            selectedChatId={selectedChatId}
            typingChats={typingChats}
            getOtherParticipant={getOtherParticipant}
            onSelectChat={handleSelectChat}
            onOpenNewChat={openStartModal}
          />
          <StartChatModal isOpen={isStartOpen} onClose={closeStartModal} onChatSelected={handleSelectChat} />
        </>
      )}

      {selectedChatId && isViewActive && (
        <ViewActivityProvider isActive={isViewActive} viewKey="/chats" isPersistent>
          {user && selectedChat ? (
            <MobileChatRoom
              key={selectedChat.id}
              chatId={selectedChat.id}
              fallbackChat={selectedChat}
              currentUserId={user.id}
              getOtherParticipant={getOtherParticipant}
              onBack={handleBackToInbox}
            />
          ) : (
            <section
              data-mobile-chat-room="true"
              className="mobile-chat-room fixed inset-0 z-50 flex flex-col bg-dark-bg overflow-hidden font-mono"
            >
              <header className="flex-shrink-0 bg-dark-bg border-b border-dark-border px-2 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleBackToInbox}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-dark-muted hover:text-brand-400 rounded"
                  aria-label="Volver atrás"
                >
                  <ArrowLeft className="w-6 h-6" aria-hidden="true" />
                </button>
                <span className="text-sm font-bold text-white">Cargando chat...</span>
              </header>
              <div className="m-auto text-center text-dark-muted p-8 flex flex-col items-center gap-3">
                <Loader2 className="w-8 h-8 text-brand-400 animate-spin" />
                <p className="text-sm font-bold text-white">Abriendo conversación...</p>
                <p className="text-xs text-dark-muted">Cargando bandeja de chat, por favor espera...</p>
              </div>
            </section>
          )}
        </ViewActivityProvider>
      )}
    </div>
  );
};
