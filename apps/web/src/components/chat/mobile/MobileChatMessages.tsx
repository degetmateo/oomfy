import React from 'react';
import { ChatMessageItem } from '../ChatMessageItem.js';
import { ChatScrollBottomButton } from '../ChatScrollBottomButton.js';

interface Props {
  scrollContainerRef: React.RefObject<HTMLDivElement>;
  contentRef: (node: HTMLDivElement | null) => void;
  messages: any[];
  currentUserId: string;
  isLoading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  showScrollBottomButton: boolean;
  highlightedMessageId: string | null;
  onScroll: () => void;
  onLoadOlder: () => void;
  onScrollToBottom: () => void;
  onReply: (message: any) => void;
  onReport: (message: any) => void;
  onDelete: (message: any) => void;
  onJumpToMessage: (messageId: string) => void;
  onRetry: (message: any) => void;
  onDismissError: (messageId: string) => void;
  onImageClick: (url: string) => void;
}

export const MobileChatMessages: React.FC<Props> = ({
  scrollContainerRef,
  contentRef,
  messages,
  currentUserId,
  isLoading,
  hasMore,
  loadingMore,
  showScrollBottomButton,
  highlightedMessageId,
  onScroll,
  onLoadOlder,
  onScrollToBottom,
  onReply,
  onReport,
  onDelete,
  onJumpToMessage,
  onRetry,
  onDismissError,
  onImageClick,
}) => (
  <div className="flex-1 min-h-0 flex flex-col relative">
    <div
      ref={scrollContainerRef}
      onScroll={onScroll}
      className="chat-scroll-container flex-1 overflow-y-auto overscroll-y-contain px-2 py-2 flex flex-col min-h-0"
    >
      {isLoading ? (
        <div className="m-auto text-center text-xs text-dark-muted font-mono">Cargando mensajes...</div>
      ) : messages.length > 0 ? (
        <div ref={contentRef} className="mt-auto flex flex-col pb-4 overflow-x-clip">
          {hasMore && (
            <div className="text-center py-1">
              <button
                type="button"
                onClick={onLoadOlder}
                disabled={loadingMore}
                className="min-h-[44px] px-3 text-xs text-brand-400 hover:text-brand-300 font-mono underline"
              >
                {loadingMore ? 'Cargando anteriores...' : 'Cargar mensajes anteriores'}
              </button>
            </div>
          )}
          {messages.map((m, idx) => {
            const prev = idx > 0 ? messages[idx - 1] : null;
            const isFirst =
              !prev ||
              prev.sender_id !== m.sender_id ||
              new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() > 300000;
            return (
              <ChatMessageItem
                key={m.id}
                message={m}
                isMe={m.sender_id === currentUserId}
                isFirstInGroup={isFirst}
                isHighlighted={highlightedMessageId === m.id}
                onReply={onReply}
                onReport={onReport}
                onDelete={onDelete}
                onJumpToMessage={onJumpToMessage}
                onRetry={onRetry}
                onDismissError={onDismissError}
                onImageClick={onImageClick}
              />
            );
          })}
          <div className="chat-bottom-anchor" aria-hidden="true" />
        </div>
      ) : (
        <div className="m-auto text-center text-xs text-dark-muted font-mono">
          <p>No hay mensajes en esta conversación.</p>
          <p className="mt-1 text-white">¡Envía un saludo!</p>
        </div>
      )}
    </div>
    <ChatScrollBottomButton visible={showScrollBottomButton} onClick={onScrollToBottom} />
  </div>
);
