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
import { NotificationController } from '../controllers/NotificationController.js';
import { PublicationController } from '../controllers/PublicationController.js';
import { PollController } from '../controllers/PollController.js';
import { syncChatListQueryOnMessage } from './chatHookHelpers.js';

export function useRealtimeSync(): void {
  const queryClient = useQueryClient();
  const { isAuthenticated, user, token } = useAuthStore();
  const userId = user?.id;
  const wasAuthRef = useRef(isAuthenticated);
  const lastSyncAtRef = useRef(0);
  const lastReturnAtRef = useRef(0);
  const wasAwayRef = useRef(false);
  const leftAtRef = useRef(0);

  useEffect(() => {
    if (isAuthenticated && token) SocketClient.getSocket(token);
  }, [isAuthenticated, token]);

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      wasAwayRef.current = false;
      leftAtRef.current = 0;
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
    const syncBadgesAndLists = () => {
      const now = Date.now();
      if (now - lastSyncAtRef.current < 1500) return;
      lastSyncAtRef.current = now;
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-infinite-list'] });
      queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
      queryClient.invalidateQueries({ queryKey: ['chats'] });
    };

    const emitLeave = () => {
      if (wasAwayRef.current) return;
      wasAwayRef.current = true;
      leftAtRef.current = Date.now();
      SocketClient.emitPresence(true, false);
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
        since: leftAtRef.current || null,
        activeChatId: SocketClient.getActiveChatId?.() ?? null,
        viewingNotifications: SocketClient.isViewingNotifications?.() ?? false,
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
      const missedNotifs = Array.isArray(data.missed_notifications) ? data.missed_notifications : [];
      if (missedNotifs.length > 0) {
        notificationIdentityMap.ingestPage(missedNotifs, data.unread_notifications_count, false);
        queryClient.invalidateQueries({ queryKey: ['notifications-infinite-list'] });
      } else if (typeof data.unread_notifications_count === 'number') {
        notificationIdentityMap.setPendingCount(data.unread_notifications_count);
      }
      if (typeof data.unread_notifications_count === 'number') {
        queryClient.setQueryData(['notifications-unread-count'], { success: true, count: Math.max(0, data.unread_notifications_count) });
      }
      if (typeof data.unread_messages_count === 'number') {
        queryClient.setQueryData(['unread-messages-count'], { success: true, count: Math.max(0, data.unread_messages_count) });
      }
      const activeCid = SocketClient.getActiveChatId?.()?.toLowerCase();
      let addedToActive = false;
      for (const [cid, msgs] of Object.entries(data.missed_messages || {})) {
        if (!Array.isArray(msgs) || msgs.length === 0) continue;
        for (const m of msgs) chatIdentityMap.upsertMessage(cid, m);
        if (activeCid && cid.toLowerCase() === activeCid) addedToActive = true;
      }
      if (addedToActive && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('oomfy:client-sync', { detail: { chatId: activeCid, serverTime: data.serverTime } }));
      }
      if (Object.keys(data.missed_messages || {}).length > 0) queryClient.invalidateQueries({ queryKey: ['chats'] });
    };

    const onNotification = (notif: any) => NotificationController.receiveRealtimeNotification(notif, queryClient);
    const onInteraction = (data: any) => PublicationController.applyRealtimeInteraction(data, queryClient);
    const onPollUpdated = (data: any) => PollController.applyRealtimePollUpdate(data, queryClient);
    const onChatMessage = (msg: any) => {
      if (!msg?.chat_id || !msg?.id) return;
      const activeCid = SocketClient.getActiveChatId?.()?.toLowerCase();
      const isVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
      const isChatActive = Boolean(activeCid && activeCid === msg.chat_id.toLowerCase() && isVisible);
      const alreadyKnown = chatIdentityMap.hasMessage(msg.chat_id, msg.id);
      const existed = chatIdentityMap.receiveRealtimeMessage(msg, userId, isChatActive);
      syncChatListQueryOnMessage(queryClient, msg, userId, isChatActive ? msg.chat_id : null);
      if (!existed) {
        queryClient.invalidateQueries({ queryKey: ['chats'] });
      }
      if (!isChatActive && msg.sender_id !== userId) {
        queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
        if (!alreadyKnown) {
          const sound = useSoundStore.getState();
          if (sound.enabled && sound.chatMessageSound) {
            SoundEngine.playChatMessage(sound.volume);
          }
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
      if (d?.chatId && d.username && d.userId !== userId) {
        chatIdentityMap.setTyping(d.chatId, d.username);
      }
    };
    const onUserStopTyping = (d: { chatId?: string; userId?: string }) => {
      if (d?.chatId && d.userId !== userId) {
        chatIdentityMap.clearTyping(d.chatId);
      }
    };
    const onDeleteMessage = (d: { chatId?: string; messageId?: string }) => {
      if (d?.chatId && d?.messageId) {
        chatIdentityMap.removeMessage(d.chatId, d.messageId);
        queryClient.invalidateQueries({ queryKey: ['chats'] });
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') emitLeave();
      else if (document.visibilityState === 'visible') {
        const wasAway = wasAwayRef.current;
        wasAwayRef.current = false;
        SocketClient.emitPresence(true, true);
        syncBadgesAndLists();
        if (wasAway) void sendReturn(false);
      }
    };
    const onPageHide = () => emitLeave();
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted || wasAwayRef.current) {
        wasAwayRef.current = false;
        SocketClient.emitPresence(true, true);
        syncBadgesAndLists();
        void sendReturn(false);
      }
    };
    const onOnline = () => {
      wasAwayRef.current = false;
      SocketClient.emitPresence(true, true);
      syncBadgesAndLists();
      void sendReturn(true);
    };
    const onConnect = () => {
      SocketClient.emitPresence(true);
      syncBadgesAndLists();
    };

    socket.on('notification', onNotification);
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
    socket.on('connect', onConnect);
    window.addEventListener('focus', syncBadgesAndLists);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', onOnline);
    return () => {
      socket.off('notification', onNotification);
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
      socket.off('connect', onConnect);
      window.removeEventListener('focus', syncBadgesAndLists);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('online', onOnline);
    };
  }, [isAuthenticated, userId, queryClient]);
}
