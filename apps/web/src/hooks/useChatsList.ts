import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SocketClient } from '../services/socket.js';
import { chatIdentityMap } from '../models/ChatIdentityMap.js';
import { ChatController } from '../controllers/ChatController.js';
import { clearUnreadInChatsQuery } from '../controllers/chatSyncHelpers.js';
import { useAllChatsTypingModel, useChatsListModel, useChatsPaginationModel } from './useChatModel.js';

export function useChatsList(userId?: string, selectedChatId?: string | null, isViewActive = true) {
  const queryClient = useQueryClient();
  const lastMissingRef = useRef<string | null>(null);
  const wasViewActiveRef = useRef(false);
  const isViewActiveRef = useRef(isViewActive);
  isViewActiveRef.current = isViewActive;
  const selectedChatIdRef = useRef(selectedChatId);
  selectedChatIdRef.current = selectedChatId;
  const prevSelectedChatIdRef = useRef<string | null | undefined>(selectedChatId);
  const isLoadingMoreRef = useRef(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const typingChats = useAllChatsTypingModel();
  const modelChats = useChatsListModel();
  const { hasMore: hasMoreChats } = useChatsPaginationModel();

  const { data: chatsData, isLoading } = useQuery<{ success: boolean; data: any[] }>({
    queryKey: ['chats'],
    queryFn: () => ChatController.fetchChats(queryClient),
    placeholderData: () => {
      const cached = chatIdentityMap.getChats();
      return cached.length > 0 ? { success: true, data: cached } : undefined;
    },
    staleTime: 10_000,
    enabled: Boolean(userId),
    refetchInterval: isViewActive ? () => (SocketClient.isConnected() ? 30_000 : 10_000) : false,
  });

  useEffect(() => {
    const prev = wasViewActiveRef.current;
    wasViewActiveRef.current = isViewActive;
    if (isViewActive && userId) {
      const becameActive = !prev;
      void ChatController.syncChatsOnViewEnter(queryClient, {
        userId,
        selectedChatId: selectedChatIdRef.current,
        isViewActive: true,
        forceChats: becameActive || chatIdentityMap.isChatsStale(1500),
      });
    }
  }, [isViewActive, userId, queryClient]);

  useEffect(() => {
    const prevSelected = prevSelectedChatIdRef.current;
    prevSelectedChatIdRef.current = selectedChatId;
    if (isViewActive && userId && prevSelected && !selectedChatId) {
      if (chatIdentityMap.isChatsStale(5_000) || !SocketClient.isConnected()) {
        void ChatController.syncChatsOnViewEnter(queryClient, {
          userId,
          selectedChatId: null,
          isViewActive: true,
          forceChats: false,
        });
      }
    }
  }, [selectedChatId, isViewActive, userId, queryClient]);

  const chats = modelChats.length > 0 ? modelChats : (chatsData?.data || []);

  useEffect(() => {
    if (!selectedChatId) { lastMissingRef.current = null; return; }
    const exists = chats.some((c) => c.id?.toLowerCase() === selectedChatId.toLowerCase());
    if (exists) lastMissingRef.current = null;
    else if (!isLoading && lastMissingRef.current !== selectedChatId) {
      lastMissingRef.current = selectedChatId;
      void queryClient.refetchQueries({ queryKey: ['chats'] });
    }
  }, [selectedChatId, isLoading, chats, queryClient]);

  useEffect(() => {
    const socket = SocketClient.getSocket();
    const handleNewChatMessage = (msg: any) => {
      if (SocketClient.isGlobalSyncAttached()) return;
      if (!msg?.chat_id || !msg?.id) return;
      const msgChatId = msg.chat_id.toLowerCase();
      const isVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
      const isActive = isViewActiveRef.current && isVisible && selectedChatIdRef.current?.toLowerCase() === msgChatId;
      ChatController.receiveRealtimeMessage(msg, userId, isActive, queryClient);
    };
    const handleTyping = (d: { chatId: string; userId: string; username: string }) => {
      if (SocketClient.isGlobalSyncAttached()) return;
      ChatController.receiveTyping(d, userId);
    };
    const handleStopTyping = (d: { chatId: string; userId: string }) => {
      if (SocketClient.isGlobalSyncAttached()) return;
      ChatController.receiveStopTyping(d, userId);
    };

    socket.on('new_chat_message', handleNewChatMessage);
    socket.on('user-typing', handleTyping);
    socket.on('user-stop-typing', handleStopTyping);
    return () => {
      socket.off('new_chat_message', handleNewChatMessage);
      socket.off('user-typing', handleTyping);
      socket.off('user-stop-typing', handleStopTyping);
    };
  }, [queryClient, userId]);

  const markChatOpened = useCallback((chatId: string) => {
    const hadUnread = (chatIdentityMap.getChat(chatId)?.unread_count ?? 0) > 0;
    if (hadUnread) {
      void ChatController.markChatAsRead(chatId, queryClient);
    } else {
      chatIdentityMap.markChatRead(chatId);
      clearUnreadInChatsQuery(queryClient, chatId);
    }
  }, [queryClient]);

  const loadMoreChats = useCallback(() => {
    if (isLoadingMoreRef.current || !chatIdentityMap.hasMoreChats()) return;
    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    void ChatController.loadMoreChats(queryClient)
      .catch(() => {})
      .finally(() => {
        isLoadingMoreRef.current = false;
        setIsLoadingMore(false);
      });
  }, [queryClient]);

  return {
    chats,
    isLoading: isLoading && chats.length === 0,
    hasMoreChats,
    isLoadingMore,
    loadMoreChats,
    markChatOpened,
    typingChats,
  };
}
