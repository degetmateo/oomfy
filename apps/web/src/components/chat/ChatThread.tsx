import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChatMessageItem } from './ChatMessageItem.js';
import { ChatInputBar } from './ChatInputBar.js';
import { ChatScrollBottomButton } from './ChatScrollBottomButton.js';
import { ChatTypingIndicator } from './ChatTypingIndicator.js';
import { ReportModal } from '../modals/ReportModal.js';
import { ImageViewerModal } from '../common/ImageViewerModal.js';
import { useChatMessages } from '../../hooks/useChatMessages.js';
import { useChatScroll } from '../../hooks/useChatScroll.js';
import { confirmAndDeleteChatMessage, emitChatTypingActivity } from '../../hooks/chatHookHelpers.js';
import { ChatController } from '../../controllers/ChatController.js';
import { useCloseOnViewInactive, useViewActive } from '../../contexts/ViewActivityContext.js';

interface Props { chat: any; currentUserId: string; }

const ChatThreadBase: React.FC<Props> = ({ chat, currentUserId }) => {
  const queryClient = useQueryClient();
  const isViewActive = useViewActive();
  const [replyingTo, setReplyingTo] = useState<any | null>(null);
  const [reportingMessage, setReportingMessage] = useState<any | null>(null);
  const [activeImage, setActiveImage] = useState<string | null>(null);
  useCloseOnViewInactive(Boolean(reportingMessage), () => setReportingMessage(null));
  useCloseOnViewInactive(Boolean(activeImage), () => setActiveImage(null));
  const {
    scrollContainerRef, contentRef, showScrollBottomButton, highlightedMessageId,
    handleScroll, scrollToBottom, scrollToMessage, snapToBottomImmediate, beginPrepend, restoreScrollAfterPrepend,
  } = useChatScroll();
  const { messages, setMessages, isLoading, hasMore, setHasMore, loadingMore, setLoadingMore, typingUser, lastTypingSentRef, typingTimerRef, sendOptimisticMessage } = useChatMessages(chat.id, currentUserId, scrollToBottom);
  const initialAnchoredRef = useRef(false);
  const mountedWithMessagesRef = useRef(!isLoading && messages.length > 0);

  useLayoutEffect(() => {
    if (!isViewActive) return;
    if (restoreScrollAfterPrepend()) return;
    if (!initialAnchoredRef.current && !isLoading && messages.length > 0) {
      initialAnchoredRef.current = true;
      const supportsScrollInitial =
        typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('scroll-initial-target', 'nearest');
      const el = scrollContainerRef.current;
      const needsJsSnap =
        !supportsScrollInitial ||
        !mountedWithMessagesRef.current ||
        Boolean(el && el.scrollHeight - el.scrollTop - el.clientHeight > 4);
      if (needsJsSnap) snapToBottomImmediate();
    }
  }, [isViewActive, isLoading, messages.length, restoreScrollAfterPrepend, snapToBottomImmediate]);

  useEffect(() => {
    if (!replyingTo || !isViewActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !reportingMessage && !activeImage) setReplyingTo(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isViewActive, replyingTo, reportingMessage, activeImage]);

  const loadOlderMessages = async () => {
    if (loadingMore || messages.length === 0) return;
    setLoadingMore(true);
    try {
      const { older, hasMore: nextMore } = await ChatController.loadOlderMessages(chat.id, messages[0].id);
      if (older.length > 0) beginPrepend();
      setHasMore(nextMore);
    } finally { setLoadingMore(false); }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-dark-bg min-w-0 overflow-hidden">
      <div className="flex-1 min-h-0 flex flex-col relative">
        <div ref={scrollContainerRef} onScroll={handleScroll} className="chat-scroll-container flex-1 overflow-y-auto px-2 sm:px-3 py-2 flex flex-col min-h-0">
          {isLoading ? (
            <div className="m-auto text-center text-xs text-dark-muted font-mono">Cargando mensajes...</div>
          ) : messages.length > 0 ? (
            <div ref={contentRef} className="mt-auto flex flex-col pb-6 overflow-x-clip">
              {hasMore && (
                <div className="text-center py-1">
                  <button type="button" onClick={loadOlderMessages} disabled={loadingMore} className="text-[11px] text-brand-400 hover:text-brand-300 font-mono underline">
                    {loadingMore ? 'Cargando anteriores...' : 'Cargar mensajes anteriores'}
                  </button>
                </div>
              )}
              {messages.map((m, idx) => {
                const prev = idx > 0 ? messages[idx - 1] : null;
                const isFirst = !prev || prev.sender_id !== m.sender_id || new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() > 300000;
                return (
                  <ChatMessageItem key={m.id} message={m} isMe={m.sender_id === currentUserId} isFirstInGroup={isFirst}
                    isHighlighted={highlightedMessageId === m.id} onReply={setReplyingTo} onReport={setReportingMessage}
                    onDelete={(msg) => void confirmAndDeleteChatMessage(chat.id, msg.id, queryClient)} onJumpToMessage={scrollToMessage}
                    onRetry={(msg) => msg.retryPayload && sendOptimisticMessage(msg.retryPayload, msg.id)}
                    onDismissError={(id) => setMessages((prev) => prev.filter((item) => item.id !== id))} onImageClick={setActiveImage} />
                );
              })}
              <div className="chat-bottom-anchor" aria-hidden="true" />
            </div>
          ) : <div className="m-auto text-center text-xs text-dark-muted font-mono"><p>No hay mensajes en esta conversación.</p><p className="mt-1 text-white">¡Envía un saludo!</p></div>}
        </div>
        <ChatScrollBottomButton visible={showScrollBottomButton} onClick={() => scrollToBottom('smooth', true)} />
      </div>
      <ChatTypingIndicator typingUser={typingUser} />
      {chat?.can_message === false ? (
        <div
          role="status"
          className="border-t border-dark-border bg-dark-card/60 px-4 py-3 text-center text-xs text-dark-muted font-sans pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        >
          {chat.cannot_message_reason || 'No puedes enviar mensajes en esta conversación.'}
        </div>
      ) : (
        <ChatInputBar replyingTo={replyingTo} onCancelReply={() => setReplyingTo(null)} onSendMessage={(p) => sendOptimisticMessage(p)} onTyping={() => emitChatTypingActivity(chat.id, lastTypingSentRef, typingTimerRef)} onFocus={() => setTimeout(() => scrollToBottom('smooth', true), 120)} />
      )}
      {Boolean(reportingMessage) && <ReportModal isOpen={Boolean(reportingMessage)} onClose={() => setReportingMessage(null)} targetType="message" targetId={reportingMessage?.id || ''} targetUsername={reportingMessage?.sender?.username} targetContent={reportingMessage?.content} />}
      {Boolean(activeImage) && <ImageViewerModal imageUrl={activeImage} onClose={() => setActiveImage(null)} />}
    </div>
  );
};

export const ChatThread = React.memo(ChatThreadBase);
