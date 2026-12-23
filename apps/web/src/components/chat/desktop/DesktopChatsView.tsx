import React, { useRef } from 'react';
import { MessageSquare, Loader2 } from 'lucide-react';
import { useChatsController } from '../../../hooks/useChatsController.js';
import { useChatThreadPool } from '../../../hooks/useChatThreadPool.js';
import { useResizableChatSidebar } from '../../../hooks/useResizableChatSidebar.js';
import { StartChatModal } from '../StartChatModal.js';
import { ChatListSidebar } from '../ChatListSidebar.js';
import { ChatThreadPane } from '../ChatThreadPane.js';

export const DesktopChatsView: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const {
    user, isViewActive, chats, isLoading, hasMoreChats, isLoadingMore, loadMoreChats, typingChats,
    selectedChatId, selectedChat, isStartOpen,
    openStartModal, closeStartModal, handleSelectChat, handleBackToInbox, getOtherParticipant,
  } = useChatsController({ isMobile: false });
  const { sidebarWidth, isResizing, startResizing, handleDividerKeyDown } = useResizableChatSidebar(containerRef);
  const { mountedThreads, selectedKey, isSelectedMounted } = useChatThreadPool({
    userId: user?.id,
    chats,
    selectedChat,
    selectedChatId,
    maxMounted: 10,
    preloadTop: 3,
  });

  return (
    <div
      ref={containerRef}
      data-chat-interface="desktop"
      className={`flex flex-1 w-full h-full overflow-hidden font-mono bg-dark-bg ${isResizing ? 'select-none' : ''}`}
    >
      <ChatListSidebar
        chats={chats}
        isLoading={isLoading}
        selectedChatId={selectedChatId}
        typingChats={typingChats}
        hasMoreChats={hasMoreChats}
        isLoadingMore={isLoadingMore}
        onLoadMore={loadMoreChats}
        width={sidebarWidth}
        showMobileDrawerTrigger={false}
        getOtherParticipant={getOtherParticipant}
        onSelectChat={handleSelectChat}
        onOpenNewChat={openStartModal}
      />
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionar panel de chats"
        aria-valuenow={sidebarWidth}
        aria-valuemin={220}
        aria-valuemax={600}
        tabIndex={0}
        data-testid="chat-split-resizer"
        onMouseDown={startResizing}
        onKeyDown={handleDividerKeyDown}
        className="flex w-1.5 cursor-col-resize items-center justify-center bg-dark-border/60 hover:bg-brand-500 active:bg-brand-400 transition-colors flex-shrink-0 select-none z-30"
      />
      <div className="relative flex-1 flex flex-col h-full min-w-0 bg-dark-bg overflow-hidden">
        {user && mountedThreads.map((entry) => (
          <ChatThreadPane
            key={entry.key}
            chatId={entry.chatId}
            fallbackChat={entry.fallback}
            currentUserId={user.id}
            isThreadActive={isViewActive && entry.key === selectedKey}
            getOtherParticipant={getOtherParticipant}
            onBackToInbox={handleBackToInbox}
          />
        ))}
        {!isSelectedMounted && (
          selectedChatId ? (
            <div className="m-auto text-center text-dark-muted p-8 flex flex-col items-center gap-3 font-mono">
              <Loader2 className="w-8 h-8 text-brand-400 animate-spin" />
              <p className="text-sm font-bold text-white">Abriendo conversación...</p>
              <p className="text-xs text-dark-muted">Cargando bandeja de chat, por favor espera...</p>
            </div>
          ) : (
            <div className="m-auto text-center text-dark-muted p-8">
              <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-30 text-brand-400" />
              <p className="text-sm font-bold text-white">Selecciona una conversación</p>
              <p className="text-xs mt-1">O inicia un nuevo mensaje con cualquier usuario.</p>
            </div>
          )
        )}
      </div>
      <StartChatModal isOpen={isStartOpen} onClose={closeStartModal} onChatSelected={handleSelectChat} />
    </div>
  );
};
