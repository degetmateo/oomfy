import { QueryClient } from '@tanstack/react-query';
import { ClientSyncPayload } from '@oomfy/shared';
import { chatIdentityMap } from '../models/ChatIdentityMap.js';
import { syncChatListQueryOnMessage } from './chatSyncHelpers.js';

export function applyRealtimeMessage(
  msg: any,
  userId: string | undefined,
  isChatActive: boolean,
  queryClient: QueryClient | null | undefined,
  bumpEpoch: () => void,
  syncUnread: (qc?: QueryClient | null) => void
): { alreadyKnown: boolean; existed: boolean } {
  if (!msg?.chat_id || !msg?.id) return { alreadyKnown: false, existed: false };
  const alreadyKnown = chatIdentityMap.hasMessage(msg.chat_id, msg.id);
  const existed = chatIdentityMap.receiveRealtimeMessage(msg, userId, isChatActive);
  const syncedQuery = queryClient ? syncChatListQueryOnMessage(queryClient, msg, userId, isChatActive ? msg.chat_id : null, alreadyKnown) : false;
  if (queryClient && (!existed || (!alreadyKnown && !syncedQuery))) {
    queryClient.invalidateQueries({ queryKey: ['chats'] });
  }
  if (queryClient && !alreadyKnown && !isChatActive && msg.sender_id !== userId) {
    bumpEpoch();
    syncUnread(queryClient);
  }
  return { alreadyKnown, existed };
}

export function applyClientSyncPayload(
  data: ClientSyncPayload,
  activeChatId: string | null | undefined,
  queryClient: QueryClient,
  bumpEpoch: () => void,
  refreshChats: (qc: QueryClient) => Promise<unknown>
): boolean {
  if (typeof data.unread_messages_count === 'number') {
    const safeCount = Math.max(0, data.unread_messages_count);
    bumpEpoch();
    chatIdentityMap.setUnreadCount(safeCount);
    queryClient.setQueryData(['unread-messages-count'], { success: true, count: safeCount });
  }
  const activeCid = activeChatId?.toLowerCase();
  let addedToActive = false;
  const missedEntries = Object.entries(data.missed_messages || {});
  for (const [cid, msgs] of missedEntries) {
    if (!Array.isArray(msgs) || msgs.length === 0) continue;
    for (const m of msgs) chatIdentityMap.upsertMessage(cid, m);
    if (activeCid && cid.toLowerCase() === activeCid) addedToActive = true;
  }
  if (missedEntries.length > 0) void refreshChats(queryClient).catch(() => {});
  return addedToActive;
}
