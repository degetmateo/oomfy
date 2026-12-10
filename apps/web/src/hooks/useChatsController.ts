import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { useNavigationType } from 'react-router-dom';
import { useAuthStore } from '../stores/authStore.js';
import { useUIStore } from '../stores/uiStore.js';
import { useChatsList } from './useChatsList.js';
import { useCloseOnViewInactive, useViewActive } from '../contexts/ViewActivityContext.js';
import { useViewSearchParams } from './useViewSearchParams.js';
import { chatIdentityMap } from '../models/ChatIdentityMap.js';
import { userIdentityMap } from '../models/UserIdentityMap.js';

export function useChatsController({ isMobile }: { isMobile: boolean }) {
  const user = useAuthStore((s) => s.user);
  const isViewActive = useViewActive();
  const navigationType = useNavigationType();
  const [searchParams, setSearchParams] = useViewSearchParams();
  const queryChatId = searchParams.get('id') || searchParams.get('chatId');
  const [selectedChatId, setSelectedChatId] = useState<string | null>(queryChatId || null);
  const [isStartOpen, setIsStartOpen] = useState(false);
  useCloseOnViewInactive(isStartOpen, () => setIsStartOpen(false));

  const prevActiveRef = useRef(isViewActive);
  const lastAppliedUrlChatIdRef = useRef<string | null>(queryChatId);
  const expectedUrlChatIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!isViewActive) return;
    if (expectedUrlChatIdRef.current !== undefined) {
      if (queryChatId !== expectedUrlChatIdRef.current) return;
      expectedUrlChatIdRef.current = undefined;
      lastAppliedUrlChatIdRef.current = queryChatId;
      return;
    }
    if (queryChatId === lastAppliedUrlChatIdRef.current) return;
    lastAppliedUrlChatIdRef.current = queryChatId;
    if (queryChatId) setSelectedChatId(queryChatId);
  }, [isViewActive, queryChatId]);

  useEffect(() => {
    const wasActive = prevActiveRef.current;
    prevActiveRef.current = isViewActive;
    if (!wasActive && isViewActive && navigationType === 'PUSH' && !queryChatId && isMobile) {
      setSelectedChatId(null);
    }
  }, [isViewActive, navigationType, queryChatId, isMobile]);

  useLayoutEffect(() => {
    useUIStore.getState().setMobileChatRoomOpen(Boolean(isMobile && isViewActive && selectedChatId));
  }, [isMobile, isViewActive, selectedChatId]);

  useEffect(() => () => { useUIStore.getState().setMobileChatRoomOpen(false); }, []);

  const { chats, isLoading, markChatOpened, typingChats } = useChatsList(user?.id, selectedChatId, isViewActive);

  const selectedChat =
    chats.find((c) => c.id?.toLowerCase() === selectedChatId?.toLowerCase()) ||
    chatIdentityMap.getChat(selectedChatId);

  const handleSelectChat = useCallback((chatId: string) => {
    expectedUrlChatIdRef.current = chatId;
    setSelectedChatId(chatId);
    setSearchParams({ id: chatId }, { replace: true });
    markChatOpened(chatId);
  }, [setSearchParams, markChatOpened]);

  const handleBackToInbox = useCallback(() => {
    expectedUrlChatIdRef.current = null;
    setSelectedChatId(null);
    setSearchParams({}, { replace: true });
  }, [setSearchParams]);

  const getOtherParticipant = useCallback((chat: any) => {
    const raw = chat?.participants?.find((p: any) => (p.user_id || p.id) !== user?.id) || {
      name: 'Usuario de oomfy', username: 'oomfy_user', icon_url: null,
    };
    const live = raw?.username ? userIdentityMap.get(raw.username) : undefined;
    return live ? { ...raw, name: live.name, username: live.username, icon_url: live.icon_url } : raw;
  }, [user?.id]);

  const openStartModal = useCallback(() => setIsStartOpen(true), []);
  const closeStartModal = useCallback(() => setIsStartOpen(false), []);

  return {
    user, isViewActive, chats, isLoading, typingChats,
    selectedChatId, selectedChat, isStartOpen,
    openStartModal, closeStartModal, handleSelectChat, handleBackToInbox, getOtherParticipant,
  };
}
