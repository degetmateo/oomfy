import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChatNudgeEventPayload, ClientSyncPayload, FollowingOnlineUpdatePayload, UserConnectedAlertPayload } from '@oomfy/shared';
import { SocketClient } from '../services/socket.js';
import { ApiClient } from '../services/api.js';
import { getAccessToken } from '../services/sessionTokenMemory.js';
import { isAccessTokenExpiringSoon } from '../services/sessionSync.js';
import { useAuthStore } from '../stores/authStore.js';
import { useEntityRegistryStore } from '../stores/entityRegistryStore.js';
import { usePresenceStore } from '../stores/presenceStore.js';
import { useRadioStore } from '../stores/radioStore.js';
import { useSoundStore } from '../stores/soundStore.js';
import { useToastStore } from '../stores/toastStore.js';
import { SoundEngine } from '../utils/soundEngine.js';
import { triggerNudgeShake } from '../utils/nudgeEffect.js';
import { notificationIdentityMap } from '../models/NotificationIdentityMap.js';
import { chatIdentityMap } from '../models/ChatIdentityMap.js';
import { ChatController } from '../controllers/ChatController.js';
import { NotificationController } from '../controllers/NotificationController.js';
import { PublicationController } from '../controllers/PublicationController.js';
import { PollController } from '../controllers/PollController.js';
import {
  enqueueInAppChatToast,
  enqueueInAppNotificationToast,
  shouldShowInAppNotifToast,
} from './realtimeNotificationHelpers.js';

export function useRealtimeSync(): void {
  const queryClient = useQueryClient();
  const { isAuthenticated, user, token } = useAuthStore();
  const userId = user?.id;
  const wasAuthRef = useRef(isAuthenticated);
  const lastSyncAtRef = useRef(0);
  const lastReturnAtRef = useRef(0);
  const wasAwayRef = useRef(false);
  const leftAtRef = useRef(0);
  const hadConnectedRef = useRef(false);
  const disconnectedAtRef = useRef(0);
  const lastVisibleAtRef = useRef(Date.now());

  useEffect(() => {
    if (isAuthenticated && token) SocketClient.getSocket(token);
  }, [isAuthenticated, token]);

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      wasAwayRef.current = false;
      leftAtRef.current = 0;
      hadConnectedRef.current = false;
      disconnectedAtRef.current = 0;
      useEntityRegistryStore.getState().clearRegistry();
      usePresenceStore.getState().clear();
      useRadioStore.getState().resetAll();
      notificationIdentityMap.clear();
      chatIdentityMap.clear();
      if (wasAuthRef.current) queryClient.clear();
      wasAuthRef.current = false;
      return;
    }
    wasAuthRef.current = true;

    const socket = SocketClient.getSocket(useAuthStore.getState().token || undefined);
    SocketClient.setGlobalSyncAttached(true);
    const syncBadgesAndLists = (force = false) => {
      const now = Date.now();
      if (!force && now - lastSyncAtRef.current < 1500) return;
      lastSyncAtRef.current = now;
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-infinite-list'] });
      queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
      queryClient.invalidateQueries({ queryKey: ['chats'] });
      queryClient.invalidateQueries({ queryKey: ['online-following'] });
    };
    const syncChatsIfStale = () => {
      if (chatIdentityMap.isChatsStale(3_000)) {
        void ChatController.fetchChats(queryClient).catch(() => {});
      }
    };

    const emitLeave = () => {
      if (wasAwayRef.current) return;
      wasAwayRef.current = true;
      leftAtRef.current = Date.now();
      SocketClient.emitPresence(true, false, false);
      socket.emit('client:leave', {
        activeChatId: SocketClient.getActiveChatId?.() ?? null,
        timestamp: leftAtRef.current,
      });
    };

    const sendReturn = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastReturnAtRef.current < 1000) return;
      lastReturnAtRef.current = now;
      const payload = {
        since: leftAtRef.current || disconnectedAtRef.current || null,
        activeChatId: SocketClient.getActiveChatId?.() ?? null,
        viewingNotifications: SocketClient.isViewingNotifications?.() ?? false,
        focused: SocketClient.isDocumentFocused(),
        chatIds: SocketClient.getTrackedChatIds?.() ?? [],
      };
      const emitNow = () => socket.emit('client:return', payload);
      if ((socket as any).connected === false) {
        const curToken = getAccessToken();
        if (!curToken || isAccessTokenExpiringSoon(curToken)) {
          const refreshed = await ApiClient.refreshAccessToken().catch(() => null);
          if (refreshed) SocketClient.getSocket(refreshed);
        }
        if (typeof (socket as any).once === 'function') (socket as any).once('connect', emitNow);
        (socket as any).connect?.();
        return;
      }
      emitNow();
    };

    const onClientSync = (data: ClientSyncPayload) => {
      if (!data || typeof data !== 'object') return;
      NotificationController.reconcileClientSync(data, queryClient);
      const activeCid = SocketClient.getActiveChatId?.()?.toLowerCase();
      const addedToActive = ChatController.reconcileClientSync(data, activeCid, queryClient);
      if (addedToActive && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('oomfy:client-sync', { detail: { chatId: activeCid, serverTime: data.serverTime } }));
      }
    };

    const onNotification = (notif: any) => {
      NotificationController.receiveRealtimeNotification(notif, queryClient);
      if (shouldShowInAppNotifToast(SocketClient.isViewingNotifications())) {
        enqueueInAppNotificationToast(notif);
      }
    };
    const onNotificationsRead = () => NotificationController.applyRemoteReadSync(queryClient);
    const onChatRead = (d: { chatId?: string }) => ChatController.applyRemoteReadSync(d?.chatId, queryClient);
    const onInteraction = (data: any) => PublicationController.applyRealtimeInteraction(data, queryClient);
    const onPollUpdated = (data: any) => PollController.applyRealtimePollUpdate(data, queryClient);
    const onChatMessage = (msg: any) => {
      if (!msg?.chat_id || !msg?.id) return;
      const activeCid = SocketClient.getActiveChatId?.()?.toLowerCase();
      const isVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
      const isChatActive = Boolean(activeCid && activeCid === msg.chat_id.toLowerCase() && isVisible);
      const { alreadyKnown } = ChatController.receiveRealtimeMessage(msg, userId, isChatActive, queryClient);
      if (!isChatActive && msg.sender_id !== userId && !alreadyKnown) {
        enqueueInAppChatToast(msg, userId, isChatActive);
        const sound = useSoundStore.getState();
        if (sound.enabled && sound.chatMessageSound) {
          SoundEngine.playChatMessage(sound.volume);
        }
      }
    };
    const onChatNudge = (payload: ChatNudgeEventPayload) => {
      if (!payload?.chatId || payload.senderId === userId) return;
      const sound = useSoundStore.getState();
      if (!sound.enabled) return;
      if (sound.nudgeSound) {
        SoundEngine.playNudge(sound.volume);
      }
      if (sound.nudgeShake) {
        triggerNudgeShake();
      }
      const activeCid = SocketClient.getActiveChatId?.()?.toLowerCase();
      const isVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
      const isViewingThisChat = Boolean(activeCid && activeCid === payload.chatId.toLowerCase() && isVisible);
      useToastStore.getState().showToast(
        `⚡ @${payload.senderUsername} te envió un zumbido`,
        'success',
        isViewingThisChat ? undefined : { actionHref: `/chats?id=${payload.chatId}`, actionLabel: 'Ver chat' }
      );
    };
    const onFollowingOnlineUpdate = (payload: FollowingOnlineUpdatePayload) => {
      if (!payload?.userId || payload.userId === userId) return;
      if (payload.type === 'online' && payload.user) {
        usePresenceStore.getState().markUserOnline(payload.user);
      } else if (payload.type === 'offline') {
        usePresenceStore.getState().markUserOffline(payload.userId);
      }
    };
    const onUserConnectedAlert = (payload: UserConnectedAlertPayload) => {
      if (!payload?.user?.id || payload.user.id === userId) return;
      usePresenceStore.getState().markUserOnline(payload.user);
      const hasOpenDialog = typeof document !== 'undefined' && Boolean(document.querySelector('dialog[open]'));
      if (!hasOpenDialog) {
        usePresenceStore.getState().pushConnectionToast(payload.user);
      }
      const sound = useSoundStore.getState();
      if (sound.enabled && sound.onlineAlertSound) {
        SoundEngine.playUserOnline(sound.volume);
      }
    };
    const onUserTyping = (d: { chatId?: string; userId?: string; username?: string }) => {
      ChatController.receiveTyping(d, userId);
    };
    const onUserStopTyping = (d: { chatId?: string; userId?: string }) => {
      ChatController.receiveStopTyping(d, userId);
    };
    const onDeleteMessage = (d: { chatId?: string; messageId?: string }) => {
      if (d?.chatId && d?.messageId) {
        ChatController.receiveMessageDeleted(d.chatId, d.messageId, queryClient);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') emitLeave();
      else if (document.visibilityState === 'visible') {
        const wasAway = wasAwayRef.current;
        const staleGap = Date.now() - lastVisibleAtRef.current > 15_000;
        wasAwayRef.current = false;
        lastVisibleAtRef.current = Date.now();
        SocketClient.emitPresence(true, true, true);
        syncBadgesAndLists();
        syncChatsIfStale();
        if (wasAway || (socket as any).connected === false || staleGap) void sendReturn(false);
      }
    };
    const onPageHide = () => emitLeave();
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted || wasAwayRef.current) {
        wasAwayRef.current = false;
        lastVisibleAtRef.current = Date.now();
        SocketClient.emitPresence(true, true, true);
        syncBadgesAndLists();
        syncChatsIfStale();
        void sendReturn(false);
      }
    };
    const onOnline = () => {
      wasAwayRef.current = false;
      lastVisibleAtRef.current = Date.now();
      SocketClient.emitPresence(true, true, SocketClient.isDocumentFocused());
      syncBadgesAndLists(true);
      syncChatsIfStale();
      void sendReturn(true);
    };
    const onDisconnect = () => {
      disconnectedAtRef.current = Date.now();
    };
    const onConnect = () => {
      const isReconnect = hadConnectedRef.current;
      hadConnectedRef.current = true;
      SocketClient.emitPresence(true);
      syncBadgesAndLists(true);
      syncChatsIfStale();
      if (isReconnect) void sendReturn(true);
      disconnectedAtRef.current = 0;
    };
    const onWindowFocus = () => {
      lastVisibleAtRef.current = Date.now();
      SocketClient.emitPresence(true, true, true);
      syncBadgesAndLists();
      if ((socket as any).connected === false) void sendReturn(false);
    };
    const onWindowBlur = () => {
      const visible = typeof document === 'undefined' || document.visibilityState === 'visible';
      SocketClient.emitPresence(true, visible, false);
    };

    if ((socket as any).connected === true) {
      hadConnectedRef.current = true;
      SocketClient.emitPresence(true);
    }

    socket.on('notification', onNotification);
    socket.on('notifications:read', onNotificationsRead);
    socket.on('chat:read', onChatRead);
    socket.on('publication-interaction-updated', onInteraction);
    socket.on('publication-poll-updated', onPollUpdated);
    socket.on('new_chat_message', onChatMessage);
    socket.on('new-message', onChatMessage);
    socket.on('chat:nudge', onChatNudge);
    socket.on('presence:following-update', onFollowingOnlineUpdate);
    socket.on('presence:user-online', onUserConnectedAlert);
    socket.on('user-typing', onUserTyping);
    socket.on('user-stop-typing', onUserStopTyping);
    socket.on('delete-message', onDeleteMessage);
    socket.on('client:sync', onClientSync);
    socket.on('disconnect', onDisconnect);
    socket.on('connect', onConnect);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', onOnline);
    return () => {
      SocketClient.setGlobalSyncAttached(false);
      socket.off('notification', onNotification);
      socket.off('notifications:read', onNotificationsRead);
      socket.off('chat:read', onChatRead);
      socket.off('publication-interaction-updated', onInteraction);
      socket.off('publication-poll-updated', onPollUpdated);
      socket.off('new_chat_message', onChatMessage);
      socket.off('new-message', onChatMessage);
      socket.off('chat:nudge', onChatNudge);
      socket.off('presence:following-update', onFollowingOnlineUpdate);
      socket.off('presence:user-online', onUserConnectedAlert);
      socket.off('user-typing', onUserTyping);
      socket.off('user-stop-typing', onUserStopTyping);
      socket.off('delete-message', onDeleteMessage);
      socket.off('client:sync', onClientSync);
      socket.off('disconnect', onDisconnect);
      socket.off('connect', onConnect);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('online', onOnline);
    };
  }, [isAuthenticated, userId, queryClient]);
}
