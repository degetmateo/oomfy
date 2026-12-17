import { useCallback, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SocketClient } from '../services/socket.js';
import { chatIdentityMap } from '../models/ChatIdentityMap.js';
import { ChatController } from '../controllers/ChatController.js';
import { clearUnreadInChatsQuery } from '../controllers/chatSyncHelpers.js';
import { useAllChatsTypingModel, useChatsListModel } from './useChatModel.js';

export function useChatsList(userId?: string, selectedChatId?: string | null, isViewActive = true) {
  const queryClient = useQueryClient();
  const lastMissingRef = useRef<string | null>(null);
  const wasViewActiveRef = useRef(false);
  const isViewActiveRef = useRef(isViewActive);
  isViewActiveRef.current = isViewActive;
  const selectedChatIdRef = useRef(selectedChatId);
  selectedChatIdRef.current = selectedChatId;
  const typingChats = useAllChatsTypingModel();
  const modelChats = useChatsListModel();

  const { data: chatsData, isLoading } = useQuery<{ success: boolean; data: any[] }>({
    queryKey: ['chats'],
    queryFn: () => ChatController.fetchChats(queryClient),
    placeholderData: () => {
      const cached = chatIdentityMap.getChats();
      return cached.length > 0 ? { success: true, data: cached } : undefined;
    },
    staleTime: 10_000,
    enabled: Boolean(userId),
    refetchInterval: isViewActive ? 10_000 : false,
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
      if (!msg?.chat_id || !msg?.id) return;
      const msgChatId = msg.chat_id.toLowerCase();
      const isActive = isViewActiveRef.current && selectedChatIdRef.current?.toLowerCase() === msgChatId;
      ChatController.receiveRealtimeMessage(msg, userId, isActive, queryClient);
    };
    const handleTyping = (d: { chatId: string; userId: string; username: string }) => ChatController.receiveTyping(d, userId);
    const handleStopTyping = (d: { chatId: string; userId: string }) => ChatController.receiveStopTyping(d, userId);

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
    chatIdentityMap.markChatRead(chatId);
    clearUnreadInChatsQuery(queryClient, chatId);
  }, [queryClient]);

  return { chats, isLoading: isLoading && chats.length === 0, markChatOpened, typingChats };
}
