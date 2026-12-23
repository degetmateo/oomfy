import { useState, useEffect, useRef, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { SocketClient } from '../services/socket.js';
import { useAuthStore } from '../stores/authStore.js';
import { useToastStore } from '../stores/toastStore.js';
import { OutgoingChatPayload } from '../components/chat/ChatInputBar.js';
import { chatIdentityMap } from '../models/ChatIdentityMap.js';
import { ChatController } from '../controllers/ChatController.js';
import { useChatMessagesModel, useChatModel, useChatTypingModel } from './useChatModel.js';
import { buildChatSendBody, buildOptimisticChatMsg } from './chatHookHelpers.js';
import { useViewActive } from '../contexts/ViewActivityContext.js';

export function useChatMessages(chatId: string, currentUserId: string, scrollToBottom: (b?: ScrollBehavior, force?: boolean) => void) {
  const queryClient = useQueryClient();
  const isViewActive = useViewActive();
  const isViewActiveRef = useRef(isViewActive);
  isViewActiveRef.current = isViewActive;

  const currentUser = useAuthStore((s) => s.user);
  const chat = useChatModel(chatId);
  const serverLastMsgId = chat?.last_message?.id ?? null;
  const messages = useChatMessagesModel(chatId);
  const typingUser = useChatTypingModel(chatId);
  const [isLoading, setIsLoading] = useState(() => !chatIdentityMap.getMessages(chatId)?.length);
  const [hasMore, setHasMore] = useState(() => chatIdentityMap.hasMore(chatId));
  const [loadingMore, setLoadingMore] = useState(false);
  const lastTypingSentRef = useRef<number>(0), typingTimerRef = useRef<any>(null);
  const prevTailIdRef = useRef<string | null>(messages[messages.length - 1]?.id ?? null);
  const hasPendingUnreadRef = useRef(Boolean(chatIdentityMap.getChat(chatId)?.unread_count));
  const scrollToBottomRef = useRef(scrollToBottom);
  scrollToBottomRef.current = scrollToBottom;

  const setMessages = useCallback((updater: any[] | ((prev: any[]) => any[])) => {
    const prev = chatIdentityMap.getMessages(chatId) || [];
    chatIdentityMap.ingestMessages(chatId, typeof updater === 'function' ? updater(prev) : updater, 'replace', Date.now(), false);
  }, [chatId]);

  const markRead = useCallback(() => {
    hasPendingUnreadRef.current = false;
    return ChatController.markChatAsRead(chatId, queryClient);
  }, [chatId, queryClient]);

  const syncMessages = useCallback((initial = false, force = false) => {
    if (initial && !chatIdentityMap.getMessages(chatId)?.length) setIsLoading(true);
    return ChatController.fetchMessages(chatId, { limit: 30, markRead: isViewActiveRef.current, force, queryClient })
      .then((list) => {
        setHasMore(chatIdentityMap.hasMore(chatId) || list.length >= 30);
        const chatUnread = chatIdentityMap.getChat(chatId)?.unread_count ?? 0;
        if (isViewActiveRef.current && (hasPendingUnreadRef.current || chatUnread > 0)) void markRead();
      })
      .catch(() => {})
      .finally(() => { if (initial) setIsLoading(false); });
  }, [chatId, queryClient, markRead]);

  useEffect(() => {
    if (!chatId) return;
    if (isViewActive) {
      SocketClient.setActiveChat(chatId);
      const chatUnread = chatIdentityMap.getChat(chatId)?.unread_count ?? 0;
      if (hasPendingUnreadRef.current || chatUnread > 0) void markRead();
      if (chatIdentityMap.needsMessagesSync(chatId)) void syncMessages(false, false);
    } else if (SocketClient.getActiveChatId()?.toLowerCase() === chatId.toLowerCase()) {
      SocketClient.setActiveChat(null);
    }
  }, [isViewActive, chatId, markRead, syncMessages]);

  useEffect(() => {
    if (chatId && serverLastMsgId && !chatIdentityMap.hasMessage(chatId, serverLastMsgId)) {
      chatIdentityMap.invalidateMessages(chatId);
      if (isViewActiveRef.current) void syncMessages(false, true);
    }
  }, [chatId, serverLastMsgId, syncMessages]);

  useEffect(() => {
    const lastMsg = messages[messages.length - 1], nextTailId = lastMsg?.id ?? null;
    if (nextTailId && nextTailId !== prevTailIdRef.current) {
      const hadPreviousTail = prevTailIdRef.current !== null;
      prevTailIdRef.current = nextTailId;
      const isMine = lastMsg.sender_id === currentUserId;
      const isVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
      if (isViewActiveRef.current) {
        if (hadPreviousTail) setTimeout(() => scrollToBottomRef.current('smooth', isMine), 30);
        if (!isMine && !String(nextTailId).startsWith('temp-')) {
          if (isVisible) void markRead();
          else hasPendingUnreadRef.current = true;
        }
      } else if (!isMine && !String(nextTailId).startsWith('temp-')) {
        hasPendingUnreadRef.current = true;
      }
    } else if (!nextTailId) {
      prevTailIdRef.current = null;
    }
  }, [messages, currentUserId, markRead]);

  useEffect(() => {
    let active = true;
    setIsLoading(!chatIdentityMap.getMessages(chatId)?.length); setHasMore(chatIdentityMap.hasMore(chatId));
    void syncMessages(true, false);
    const socket = SocketClient.getSocket();
    const joinAndSync = () => {
      socket.emit('join-chat', chatId);
      if (active && isViewActiveRef.current) void syncMessages(false, true);
    };
    SocketClient.trackChatRoom(chatId);
    if (isViewActiveRef.current) SocketClient.setActiveChat(chatId);
    socket.emit('join-chat', chatId);

    const handleMessage = (msg: any) => {
      if (SocketClient.isGlobalSyncAttached()) return;
      if (msg?.chat_id?.toLowerCase() !== chatId.toLowerCase()) return;
      const isMine = msg.sender_id === currentUserId;
      const isVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
      ChatController.receiveRealtimeMessage(msg, currentUserId, isViewActiveRef.current && isVisible, queryClient);
      if (isViewActiveRef.current && !isMine) {
        if (isVisible) void markRead();
        else hasPendingUnreadRef.current = true;
      }
    };
    const handleTyping = (d: { chatId: string; userId: string; username: string }) => {
      if (SocketClient.isGlobalSyncAttached()) return;
      if (d?.chatId?.toLowerCase() === chatId.toLowerCase()) ChatController.receiveTyping(d, currentUserId);
    };
    const handleStopTyping = (d: { chatId: string; userId: string }) => {
      if (SocketClient.isGlobalSyncAttached()) return;
      if (d?.chatId?.toLowerCase() === chatId.toLowerCase()) ChatController.receiveStopTyping(d, currentUserId);
    };
    const handleDelete = (d: { chatId?: string; messageId?: string }) => {
      if (SocketClient.isGlobalSyncAttached()) return;
      if (!d?.messageId || (d.chatId && d.chatId.toLowerCase() !== chatId.toLowerCase())) return;
      ChatController.receiveMessageDeleted(chatId, d.messageId, queryClient);
    };
    const onFallbackSync = () => {
      if (!isViewActiveRef.current || document.visibilityState !== 'visible') return;
      if (hasPendingUnreadRef.current) void markRead();
      if (!SocketClient.isConnected()) void syncMessages(false, true);
    };
    const onClientSyncEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ chatId?: string }>).detail;
      if (isViewActiveRef.current && detail?.chatId === chatId.toLowerCase()) { void markRead(); scrollToBottomRef.current('smooth', false); }
    };

    ['new-message', 'new_chat_message'].forEach((ev) => socket.on(ev, handleMessage));
    socket.on('connect', joinAndSync); socket.on('user-typing', handleTyping);
    socket.on('user-stop-typing', handleStopTyping); socket.on('delete-message', handleDelete);
    document.addEventListener('visibilitychange', onFallbackSync); window.addEventListener('focus', onFallbackSync);
    window.addEventListener('oomfy:client-sync', onClientSyncEvent);
    return () => {
      active = false;
      if (typingTimerRef.current) { clearTimeout(typingTimerRef.current); typingTimerRef.current = null; }
      if (SocketClient.getActiveChatId()?.toLowerCase() === chatId.toLowerCase()) SocketClient.setActiveChat(null);
      ['new-message', 'new_chat_message'].forEach((ev) => socket.off(ev, handleMessage));
      socket.off('connect', joinAndSync); socket.off('user-typing', handleTyping);
      socket.off('user-stop-typing', handleStopTyping); socket.off('delete-message', handleDelete);
      document.removeEventListener('visibilitychange', onFallbackSync); window.removeEventListener('focus', onFallbackSync);
      window.removeEventListener('oomfy:client-sync', onClientSyncEvent);
      if (lastTypingSentRef.current > 0) socket.emit('typing-stop', { chatId });
    };
  }, [chatId, currentUserId, queryClient, markRead, syncMessages]);

  const sendOptimisticMessage = async (payload: OutgoingChatPayload, existingTempId?: string) => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    lastTypingSentRef.current = 0; SocketClient.getSocket().emit('typing-stop', { chatId });
    const tempId = existingTempId || `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimisticMsg = buildOptimisticChatMsg(tempId, chatId, currentUserId, currentUser, payload);
    chatIdentityMap.upsertMessage(chatId, optimisticMsg, existingTempId);
    setTimeout(() => scrollToBottomRef.current('smooth', true), 20);
    try {
      await ChatController.sendMessage(chatId, buildChatSendBody(chatId, payload), tempId, queryClient);
    } catch (err: any) {
      if (err?.status === 403) {
        chatIdentityMap.removeMessage(chatId, tempId);
        chatIdentityMap.patchChat(chatId, (c) => ({ ...c, can_message: false, cannot_message_reason: err.message || 'No puedes enviar mensajes en esta conversación.' }));
        useToastStore.getState().showToast(err.message || 'No puedes enviar mensajes a este usuario.', 'error');
        queryClient.invalidateQueries({ queryKey: ['chats'] });
        return;
      }
      chatIdentityMap.upsertMessage(chatId, { ...optimisticMsg, deliveryState: 'error' }, tempId);
    }
  };

  return { messages, setMessages, isLoading, hasMore, setHasMore, loadingMore, setLoadingMore, typingUser, lastTypingSentRef, typingTimerRef, sendOptimisticMessage };
}
