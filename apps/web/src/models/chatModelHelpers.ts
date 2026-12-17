import { PublicUser } from '@oomfy/shared';

export interface ChatSnapshot { chats: any[]; messagesByChat: Record<string, any[]>; }

export function safeTimeMs(raw?: string | null): number {
  if (!raw) return 0;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function mergeMessagesList(existing: any[], incoming: any[], mode: 'replace' | 'prepend' | 'append'): any[] {
  const map = new Map<string, any>();
  const base = mode === 'replace' ? incoming : mode === 'prepend' ? [...incoming, ...existing] : [...existing, ...incoming];
  for (const m of base) {
    if (!m?.id) continue;
    const prev = map.get(m.id);
    map.set(m.id, prev ? { ...prev, ...m } : m);
  }
  return Array.from(map.values()).sort((a, b) => safeTimeMs(a.created_at) - safeTimeMs(b.created_at));
}

export function extractMessageSnippet(msg: any): string {
  if (!msg) return 'Mensaje';
  if (msg.content) return msg.content;
  if (msg.quoted_publication) return 'Compartió una publicación';
  if (msg.gif_url) return 'GIF';
  if (msg.media_urls?.length) return 'Imagen';
  if (Array.isArray(msg.embeds) && msg.embeds.some((e: any) => e?.type === 'video')) return 'Video';
  return 'Mensaje';
}

export function applyLastMessageToChat(chats: Map<string, any>, key: string, msg: any | null, force = false): boolean {
  const chat = chats.get(key);
  if (!chat) return false;
  if (msg === null) {
    if (!force || !chat.last_message) return false;
    chats.set(key, { ...chat, last_message: null });
    return true;
  }
  if (!msg) return false;
  const msgTs = safeTimeMs(msg.created_at);
  const currentLastTs = safeTimeMs(chat.last_message?.created_at);
  if (!force && chat.last_message && chat.last_message.id !== msg.id && msgTs < currentLastTs) return false;
  const nextUpdatedAt = msgTs >= safeTimeMs(chat.updated_at) ? (msg.created_at || chat.updated_at) : chat.updated_at;
  chats.set(key, {
    ...chat,
    last_message: { id: msg.id, content: extractMessageSnippet(msg), sender_id: msg.sender_id, created_at: msg.created_at },
    updated_at: nextUpdatedAt,
  });
  return true;
}

export function mergeChatEntity(
  existing: any | undefined,
  incoming: any,
  isAuthoritative: boolean,
  fetchedAt: number,
  cachedMessages?: any[],
  recentlyReadAt?: number
): any {
  if (!existing) {
    const baseUnread = typeof incoming.unread_count === 'number' ? incoming.unread_count : 0;
    return recentlyReadAt && recentlyReadAt >= fetchedAt ? { ...incoming, unread_count: 0 } : { ...incoming, unread_count: baseUnread };
  }
  if (!isAuthoritative) {
    const existingTs = Math.max(safeTimeMs(existing.last_message?.created_at), safeTimeMs(existing.updated_at));
    const incomingTs = Math.max(safeTimeMs(incoming.last_message?.created_at), safeTimeMs(incoming.updated_at));
    return existingTs >= incomingTs ? existing : { ...existing, ...incoming };
  }
  const merged = { ...existing, ...incoming };
  if (recentlyReadAt && recentlyReadAt >= fetchedAt) merged.unread_count = 0;
  else if (typeof incoming.unread_count !== 'number') merged.unread_count = existing.unread_count ?? 0;

  const existingLast = existing.last_message;
  const incomingLast = incoming.last_message;
  const existingLastTs = safeTimeMs(existingLast?.created_at);
  const incomingLastTs = safeTimeMs(incomingLast?.created_at);
  const hasNewerRealtime =
    Boolean(existingLast?.id) &&
    existingLast.id !== incomingLast?.id &&
    existingLastTs > incomingLastTs &&
    (existingLastTs > fetchedAt || Boolean(cachedMessages?.some((m) => m.id === existingLast.id && (m.deliveryState || safeTimeMs(m.created_at) > fetchedAt))));
  if (hasNewerRealtime) {
    merged.last_message = existingLast;
    if (safeTimeMs(existing.updated_at) > safeTimeMs(incoming.updated_at)) merged.updated_at = existing.updated_at;
  }
  return merged;
}

export function isCachedMessagesOutOfSync(chat: any, cachedMessages: any[] | undefined, fetchedAt: number): boolean {
  if (!cachedMessages) return false;
  const serverLastId = chat?.last_message?.id ? String(chat.last_message.id) : null;
  if (serverLastId) return !cachedMessages.some((m) => m?.id === serverLastId);
  const nonOptimistic = cachedMessages.filter((m) => !m?.deliveryState);
  if (chat?.last_message === null && nonOptimistic.length > 0) {
    return safeTimeMs(nonOptimistic[nonOptimistic.length - 1]?.created_at) <= fetchedAt;
  }
  return false;
}

export function patchParticipantEntity(part: any, u: PublicUser): any {
  if (!part) return part;
  const sameId = part.user_id === u.id || part.id === u.id;
  const sameName = part.username?.toLowerCase() === u.username.toLowerCase();
  if (!sameId && !sameName) return part;
  return { ...part, name: u.name, username: u.username, icon_url: u.icon_url };
}

export function sortChatsDesc(chats: Iterable<any>): any[] {
  return Array.from(chats).sort((a, b) => {
    const tsA = Math.max(safeTimeMs(a?.last_message?.created_at), safeTimeMs(a?.updated_at), safeTimeMs(a?.created_at));
    const tsB = Math.max(safeTimeMs(b?.last_message?.created_at), safeTimeMs(b?.updated_at), safeTimeMs(b?.created_at));
    return tsB - tsA;
  });
}

export function syncParticipantInStores(chats: Map<string, any>, messagesByChat: Map<string, any[]>, user: PublicUser): string[] {
  const changed: string[] = [];
  for (const [k, chat] of chats.entries()) {
    if (!Array.isArray(chat.participants)) continue;
    const nextParts = chat.participants.map((p: any) => patchParticipantEntity(p, user));
    if (nextParts.some((p: any, i: number) => p !== chat.participants[i])) {
      chats.set(k, { ...chat, participants: nextParts });
      changed.push(`chat:${k}`, '__chats__');
    }
  }
  for (const [k, list] of messagesByChat.entries()) {
    const nextList = list.map((m) => (m.sender ? { ...m, sender: patchParticipantEntity(m.sender, user) } : m));
    if (nextList.some((m, i) => m !== list[i])) {
      messagesByChat.set(k, nextList);
      changed.push(`msg:${k}`);
    }
  }
  return changed;
}

export function buildChatSnapshot(chatsCache: any[], messagesByChat: Map<string, any[]>): ChatSnapshot {
  const out: Record<string, any[]> = {};
  for (const [k, list] of messagesByChat.entries()) out[k] = list.slice(-30);
  return { chats: chatsCache.slice(0, 40), messagesByChat: out };
}

export function hydrateChatMap(
  data: ChatSnapshot | null | undefined,
  messagesByChat: Map<string, any[]>,
  ingestChats: (items: any[], ts: number, mark: boolean) => void,
  ingestMessages: (id: string, msgs: any[], mode: 'replace', ts: number, mark: boolean, hasMore?: boolean, updateLast?: boolean) => void
): void {
  if (data?.chats?.length) ingestChats(data.chats, 0, false);
  for (const [k, msgs] of Object.entries(data?.messagesByChat || {})) {
    if (!messagesByChat.has(k.toLowerCase()) && Array.isArray(msgs) && msgs.length) {
      ingestMessages(k, msgs, 'replace', 0, false, undefined, false);
    }
  }
}
