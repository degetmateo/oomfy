import React, { useLayoutEffect, useRef } from 'react';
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
    hasMoreChats,
    isLoadingMore,
    loadMoreChats,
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

  const inboxHostRef = useRef<HTMLDivElement | null>(null);
  const isInboxHidden = Boolean(selectedChatId);

  useLayoutEffect(() => {
    const el = inboxHostRef.current;
    if (!el) return;
    (el as any).inert = isInboxHidden;
  }, [isInboxHidden]);

  return (
    <div data-chat-interface="mobile" className="relative flex flex-1 w-full h-full overflow-hidden font-mono bg-dark-bg">
      <div
        ref={inboxHostRef}
        aria-hidden={isInboxHidden}
        className={isInboxHidden ? 'spa-view-inactive' : 'flex flex-1 w-full h-full overflow-hidden'}
      >
        <MobileChatInbox
          chats={chats}
          isLoading={isLoading}
          selectedChatId={selectedChatId}
          typingChats={typingChats}
          hasMoreChats={hasMoreChats}
          isLoadingMore={isLoadingMore}
          onLoadMore={loadMoreChats}
          isHidden={isInboxHidden}
          getOtherParticipant={getOtherParticipant}
          onSelectChat={handleSelectChat}
          onOpenNewChat={openStartModal}
        />
      </div>

      {!selectedChatId && (
        <StartChatModal isOpen={isStartOpen} onClose={closeStartModal} onChatSelected={handleSelectChat} />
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
              style={{ top: '0px', bottom: '0px', height: 'auto' }}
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
