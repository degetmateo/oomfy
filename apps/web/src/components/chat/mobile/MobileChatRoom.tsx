import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiClient } from '../../../services/api.js';
import { useChatModel } from '../../../hooks/useChatModel.js';
import { useChatScroll } from '../../../hooks/useChatScroll.js';
import { useChatMessages } from '../../../hooks/useChatMessages.js';
import { useMobileChatViewport } from '../../../hooks/useMobileChatViewport.js';
import { useCloseOnViewInactive, useViewActive } from '../../../contexts/ViewActivityContext.js';
import { confirmAndDeleteChatMessage, emitChatTypingActivity } from '../../../hooks/chatHookHelpers.js';
import { ChatTypingIndicator } from '../ChatTypingIndicator.js';
import { ReportModal } from '../../modals/ReportModal.js';
import { ImageViewerModal } from '../../common/ImageViewerModal.js';
import { MobileChatHeader } from './MobileChatHeader.js';
import { MobileChatMessages } from './MobileChatMessages.js';
import { MobileChatComposer } from './MobileChatComposer.js';

interface Props {
  chatId: string;
  fallbackChat: any;
  currentUserId: string;
  getOtherParticipant: (chat: any) => any;
  onBack: () => void;
}

export const MobileChatRoom: React.FC<Props> = ({
  chatId, fallbackChat, currentUserId, getOtherParticipant, onBack,
}) => {
  const queryClient = useQueryClient();
  const isViewActive = useViewActive();
  const chat = useChatModel(chatId) || fallbackChat;
  const [replyingTo, setReplyingTo] = useState<any | null>(null);
  const [reportingMessage, setReportingMessage] = useState<any | null>(null);
  const [activeImage, setActiveImage] = useState<string | null>(null);
  useCloseOnViewInactive(Boolean(reportingMessage), () => setReportingMessage(null));
  useCloseOnViewInactive(Boolean(activeImage), () => setActiveImage(null));

  const {
    scrollContainerRef, contentRef, showScrollBottomButton, highlightedMessageId,
    handleScroll, scrollToBottom, scrollToMessage, snapToBottomImmediate,
    beginPrepend, restoreScrollAfterPrepend, syncViewportResize,
  } = useChatScroll();
  const {
    messages, setMessages, isLoading, hasMore, setHasMore, loadingMore, setLoadingMore,
    typingUser, lastTypingSentRef, typingTimerRef, sendOptimisticMessage,
  } = useChatMessages(chat.id, currentUserId, scrollToBottom);
  const { isKeyboardOpen, viewportStyle } = useMobileChatViewport({
    enabled: isViewActive,
    onViewportChange: ({ keyboardOpen }) => {
      syncViewportResize();
      if (keyboardOpen) scrollToBottom('instant', false);
    },
  });

  const roomRef = useRef<HTMLElement | null>(null);
  const initialAnchoredRef = useRef(false);

  useEffect(() => {
    const roomEl = roomRef.current;
    if (!roomEl || !isViewActive) return;
    const onTouchMove = (e: TouchEvent) => {
      if (!e.cancelable) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const scrollable = target.closest('.chat-scroll-container, .overflow-y-auto, [role="dialog"], [role="listbox"], [role="tabpanel"]');
      if (scrollable) return;
      const textarea = target.closest('textarea');
      if (textarea && textarea.scrollHeight > textarea.clientHeight) return;
      e.preventDefault();
    };
    roomEl.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => roomEl.removeEventListener('touchmove', onTouchMove);
  }, [isViewActive]);
  useLayoutEffect(() => {
    if (!isViewActive) return;
    if (restoreScrollAfterPrepend()) return;
    if (!initialAnchoredRef.current && !isLoading && messages.length > 0) {
      initialAnchoredRef.current = true;
      snapToBottomImmediate();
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
      const res = await ApiClient.get<{ success: boolean; data: any[] }>(`/chats/${chat.id}/messages?limit=30&older_id=${messages[0].id}`);
      const older = res.data || [];
      if (older.length > 0) beginPrepend();
      setMessages((prev) => [...older, ...prev]);
      setHasMore(older.length >= 30);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section
      ref={roomRef}
      data-mobile-chat-room="true"
      data-chat-thread-id={chat.id}
      data-keyboard-open={isKeyboardOpen ? 'true' : 'false'}
      style={viewportStyle}
      className="mobile-chat-room fixed inset-x-0 top-0 z-50 flex flex-col bg-dark-bg overflow-hidden font-mono"
    >
      <MobileChatHeader chat={chat} getOtherParticipant={getOtherParticipant} onBack={onBack} />
      <MobileChatMessages
        scrollContainerRef={scrollContainerRef} contentRef={contentRef} messages={messages} currentUserId={currentUserId}
        isLoading={isLoading} hasMore={hasMore} loadingMore={loadingMore}
        showScrollBottomButton={showScrollBottomButton} highlightedMessageId={highlightedMessageId}
        onScroll={handleScroll} onLoadOlder={() => void loadOlderMessages()}
        onScrollToBottom={() => scrollToBottom('smooth', true)} onReply={setReplyingTo}
        onReport={setReportingMessage} onDelete={(m) => void confirmAndDeleteChatMessage(m.id, setMessages, queryClient)}
        onJumpToMessage={scrollToMessage} onRetry={(m) => m.retryPayload && sendOptimisticMessage(m.retryPayload, m.id)}
        onDismissError={(id) => setMessages((prev) => prev.filter((item) => item.id !== id))} onImageClick={setActiveImage}
      />
      <ChatTypingIndicator typingUser={typingUser} />
      {chat?.can_message === false ? (
        <div role="status" className="border-t border-dark-border bg-dark-card/60 px-4 py-3 text-center text-xs text-dark-muted font-sans pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
          {chat.cannot_message_reason || 'No puedes enviar mensajes en esta conversación.'}
        </div>
      ) : (
        <MobileChatComposer
          replyingTo={replyingTo} isKeyboardOpen={isKeyboardOpen} onCancelReply={() => setReplyingTo(null)}
          onSendMessage={(p) => sendOptimisticMessage(p)}
          onTyping={() => emitChatTypingActivity(chat.id, lastTypingSentRef, typingTimerRef)}
          onInputFocus={() => { syncViewportResize(); scrollToBottom('instant', false); }}
        />
      )}
      {Boolean(reportingMessage) && <ReportModal isOpen onClose={() => setReportingMessage(null)} targetType="message" targetId={reportingMessage?.id || ''} targetUsername={reportingMessage?.sender?.username} targetContent={reportingMessage?.content} />}
      {Boolean(activeImage) && <ImageViewerModal imageUrl={activeImage} onClose={() => setActiveImage(null)} />}
    </section>
  );
};
