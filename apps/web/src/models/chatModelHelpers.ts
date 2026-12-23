import { PublicUser } from '@oomfy/shared';

export interface ChatSnapshot { chats: any[]; messagesByChat: Record<string, any[]>; }
export interface MergeChatMeta {
  localLastReceivedAt?: number;
  isExistingLastDeleted?: boolean;
  isIncomingLastDeleted?: boolean;
  messagesFetchedAt?: number;
}

export function safeTimeMs(raw?: string | null): number {
  if (!raw) return 0;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

export function areChatsEqual(a: any, b: any): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (
    a.id !== b.id ||
    a.updated_at !== b.updated_at ||
    (a.unread_count ?? 0) !== (b.unread_count ?? 0) ||
    a.can_message !== b.can_message ||
    (a.cannot_message_reason ?? null) !== (b.cannot_message_reason ?? null)
  ) return false;
  const la = a.last_message, lb = b.last_message;
  if (Boolean(la) !== Boolean(lb)) return false;
  if (la && lb && (la.id !== lb.id || la.content !== lb.content || la.sender_id !== lb.sender_id || la.created_at !== lb.created_at)) {
    return false;
  }
  const pa = Array.isArray(a.participants) ? a.participants : [];
  const pb = Array.isArray(b.participants) ? b.participants : [];
  if (pa.length !== pb.length) return false;
  for (let i = 0; i < pa.length; i++) {
    const x = pa[i], y = pb[i];
    if (x === y) continue;
    if (!x || !y || x.id !== y.id || x.user_id !== y.user_id || x.username !== y.username || x.name !== y.name || (x.icon_url ?? null) !== (y.icon_url ?? null)) {
      return false;
    }
  }
  return true;
}

export function areMessageArraysEqual(prev: any[], next: any[]): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    const a = prev[i], b = next[i];
    if (a === b) continue;
    if (
      !a || !b ||
      a.id !== b.id ||
      a.content !== b.content ||
      a.status !== b.status ||
      a.deliveryState !== b.deliveryState ||
      a.created_at !== b.created_at ||
      a.updated_at !== b.updated_at ||
      (a.gif_url ?? null) !== (b.gif_url ?? null) ||
      (a.media_urls?.length ?? 0) !== (b.media_urls?.length ?? 0) ||
      (a.embeds?.length ?? 0) !== (b.embeds?.length ?? 0) ||
      (a.reply_to?.id ?? null) !== (b.reply_to?.id ?? null)
    ) return false;
  }
  return true;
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
  const nextContent = extractMessageSnippet(msg);
  const nextUpdatedAt = msgTs >= safeTimeMs(chat.updated_at) ? (msg.created_at || chat.updated_at) : chat.updated_at;
  if (
    chat.last_message &&
    chat.last_message.id === msg.id &&
    chat.last_message.content === nextContent &&
    chat.last_message.sender_id === msg.sender_id &&
    chat.last_message.created_at === msg.created_at &&
    chat.updated_at === nextUpdatedAt
  ) return false;
  chats.set(key, {
    ...chat,
    last_message: { id: msg.id, content: nextContent, sender_id: msg.sender_id, created_at: msg.created_at },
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
  recentlyReadAt?: number,
  meta?: MergeChatMeta
): any {
  const isRecentlyRead = Boolean(recentlyReadAt && recentlyReadAt >= fetchedAt - 3_000);
  if (!existing) {
    const baseUnread = typeof incoming.unread_count === 'number' ? incoming.unread_count : 0;
    return isRecentlyRead ? { ...incoming, unread_count: 0 } : { ...incoming, unread_count: baseUnread };
  }
  if (!isAuthoritative) {
    const existingTs = Math.max(safeTimeMs(existing.last_message?.created_at), safeTimeMs(existing.updated_at));
    const incomingTs = Math.max(safeTimeMs(incoming.last_message?.created_at), safeTimeMs(incoming.updated_at));
    return existingTs >= incomingTs ? existing : { ...existing, ...incoming };
  }
  const merged = { ...existing, ...incoming };
  if (isRecentlyRead) merged.unread_count = 0;
  else if (typeof incoming.unread_count !== 'number') merged.unread_count = existing.unread_count ?? 0;

  const existingLast = existing.last_message;
  const incomingLast = incoming.last_message;
  const existingLastTs = safeTimeMs(existingLast?.created_at);
  const incomingLastTs = safeTimeMs(incomingLast?.created_at);
  const keepDeletedFallback = Boolean(meta?.isIncomingLastDeleted && !meta?.isExistingLastDeleted);
  const hasNewerLocal =
    Boolean(existingLast?.id) &&
    existingLast.id !== incomingLast?.id &&
    !meta?.isExistingLastDeleted &&
    (!incomingLast || existingLastTs > incomingLastTs) &&
    (
      Boolean(cachedMessages?.some((m) => m.id === existingLast.id && Boolean(m.deliveryState))) ||
      (meta?.localLastReceivedAt ?? 0) >= fetchedAt - 15_000 ||
      (Boolean(cachedMessages?.some((m) => m.id === existingLast.id)) && (meta?.messagesFetchedAt ?? 0) >= fetchedAt - 15_000) ||
      existingLastTs > fetchedAt
    );
  if (keepDeletedFallback || hasNewerLocal) {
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
