import { QueryClient } from '@tanstack/react-query';
import { chatIdentityMap } from '../models/ChatIdentityMap.js';
import { extractMessageSnippet } from '../models/chatModelHelpers.js';

export async function runBounded<T>(items: T[], concurrency: number, fn: (item: T) => Promise<void>): Promise<void> {
  if (items.length === 0) return;
  let index = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const current = items[index++];
      await fn(current).catch(() => {});
    }
  });
  await Promise.all(workers);
}

export function clearUnreadInChatsQuery(queryClient: QueryClient | null | undefined, chatId: string): void {
  if (!queryClient || !chatId) return;
  const key = chatId.toLowerCase();
  queryClient.setQueryData(['chats'], (old: any) => {
    if (!old?.data) return old;
    const target = old.data.find((c: any) => c.id?.toLowerCase() === key);
    if (!target || !target.unread_count) return old;
    return {
      ...old,
      data: old.data.map((c: any) => (c.id?.toLowerCase() === key ? { ...c, unread_count: 0 } : c)),
    };
  });
}

export function syncChatListQueryOnMessage(
  queryClient: QueryClient,
  msg: any,
  userId?: string,
  selectedChatId?: string | null,
  alreadyKnown = false
): boolean {
  const msgChatId = msg?.chat_id?.toLowerCase();
  if (!msgChatId || !msg?.id) return false;
  const isActive = selectedChatId?.toLowerCase() === msgChatId;
  let found = false;
  queryClient.setQueryData(['chats'], (oldData: any) => {
    if (!oldData?.data) return oldData;
    const list = [...oldData.data];
    const index = list.findIndex((c: any) => c.id?.toLowerCase() === msgChatId);
    if (index === -1) return oldData;
    found = true;
    const prev = list[index];
    const duplicate = alreadyKnown || prev.last_message?.id === msg.id;
    const nextUnread = isActive
      ? 0
      : duplicate
        ? (prev.unread_count || 0)
        : (prev.unread_count || 0) + (msg.sender_id !== userId ? 1 : 0);
    const target = {
      ...prev,
      last_message: { id: msg.id, content: extractMessageSnippet(msg), sender_id: msg.sender_id, created_at: msg.created_at },
      unread_count: nextUnread,
      updated_at: msg.created_at || prev.updated_at,
    };
    list.splice(index, 1);
    list.unshift(target);
    return { ...oldData, data: list };
  });
  return found;
}

export function selectChatsNeedingMessageSync(
  chats: any[],
  selectedChatId?: string | null,
  maxBackgroundSync = 6,
  topInboxCount = 5
): string[] {
  const selectedKey = selectedChatId?.toLowerCase() || null;
  const chosen: string[] = [];
  const seen = new Set<string>();
  const tryPush = (chatId?: string | null) => {
    if (!chatId || chosen.length >= maxBackgroundSync) return;
    const key = chatId.toLowerCase();
    if (key === selectedKey || seen.has(key) || !chatIdentityMap.needsMessagesSync(key)) return;
    seen.add(key);
    chosen.push(chatId);
  };

  for (const c of chats) if ((c?.unread_count ?? 0) > 0) tryPush(c.id);
  for (const c of chats) if (c?.id && chatIdentityMap.getMessages(c.id) !== undefined) tryPush(c.id);
  for (const c of chats.slice(0, topInboxCount)) tryPush(c?.id);
  return chosen;
}
