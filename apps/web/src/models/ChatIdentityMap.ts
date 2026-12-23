import { PublicUser } from '@oomfy/shared';
import { ObservableSubject, Listener } from './ObservableSubject.js';
import { userIdentityMap } from './UserIdentityMap.js';
import {
  applyLastMessageToChat, areChatsEqual, areMessageArraysEqual, buildChatSnapshot, ChatSnapshot, hydrateChatMap,
  isCachedMessagesOutOfSync, mergeChatEntity, mergeMessagesList, sortChatsDesc, syncParticipantInStores,
} from './chatModelHelpers.js';

export type { ChatSnapshot };

export class ChatIdentityMap {
  private static readonly MAX_CHATS = 250;
  private static readonly MAX_MESSAGE_THREADS = 25;
  private static readonly MAX_MESSAGES_PER_THREAD = 150;
  private static readonly MAX_TRACKED_MSG_IDS = 500;
  private static instance: ChatIdentityMap;
  private chats = new Map<string, any>();
  private chatsCache: any[] = [];
  private chatsHasMore = false;
  private chatsNextCursor: string | null = null;
  private chatsLoadedExtraPages = false;
  private chatsPaginationCache: { hasMore: boolean; nextCursor: string | null } = { hasMore: false, nextCursor: null };
  private messagesByChat = new Map<string, any[]>();
  private hasMoreByChat = new Map<string, boolean>();
  private chatsFetchedAt = 0;
  private messagesFetchedAt = new Map<string, number>();
  private recentlyReadAt = new Map<string, number>();
  private localMessageReceivedAt = new Map<string, number>();
  private deletedMessageIds = new Set<string>();
  private unreadCount: number | null = null;
  private typingByChat = new Map<string, string>();
  private typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private typingCache: Record<string, string> = {};
  private subject = new ObservableSubject();

  private constructor() { userIdentityMap.onUserSynced((u) => this.syncParticipant(u)); }
  public static getInstance(): ChatIdentityMap { return (this.instance ??= new ChatIdentityMap()); }
  private rebuildChats(): void { this.chatsCache = sortChatsDesc(this.chats.values()); }
  private rebuildTyping(): void { this.typingCache = Object.fromEntries(this.typingByChat.entries()); }

  public getChats(): any[] { return this.chatsCache; }
  public getChat(id?: string | null): any | undefined { return id ? this.chats.get(id.toLowerCase()) : undefined; }
  public getChatsPagination(): { hasMore: boolean; nextCursor: string | null } { return this.chatsPaginationCache; }
  public hasMoreChats(): boolean { return this.chatsHasMore; }
  public getChatsNextCursor(): string | null { return this.chatsNextCursor; }
  public getTyping(id?: string | null): string | null { return id ? (this.typingByChat.get(id.toLowerCase()) ?? null) : null; }
  public getAllTyping(): Record<string, string> { return this.typingCache; }
  public getUnreadCount(): number | null { return this.unreadCount; }
  public hasMessage(chatId?: string | null, msgId?: string | null): boolean {
    return Boolean(chatId && msgId && this.messagesByChat.get(chatId.toLowerCase())?.some((m) => m.id === msgId));
  }
  public getLocalReceivedAt(msgId?: string | null): number {
    return msgId ? (this.localMessageReceivedAt.get(msgId) ?? 0) : 0;
  }
  public isMessageDeleted(msgId?: string | null): boolean {
    return Boolean(msgId && this.deletedMessageIds.has(msgId));
  }
  private recordLocalReceived(msgId?: string | null, ts = Date.now()): void {
    if (!msgId) return;
    this.localMessageReceivedAt.delete(msgId);
    this.localMessageReceivedAt.set(msgId, ts);
    while (this.localMessageReceivedAt.size > ChatIdentityMap.MAX_TRACKED_MSG_IDS) {
      const oldest = this.localMessageReceivedAt.keys().next().value;
      if (oldest === undefined) break;
      this.localMessageReceivedAt.delete(oldest);
    }
  }
  private markMessageDeleted(msgId?: string | null): void {
    if (!msgId) return;
    this.deletedMessageIds.delete(msgId);
    this.deletedMessageIds.add(msgId);
    while (this.deletedMessageIds.size > ChatIdentityMap.MAX_TRACKED_MSG_IDS) {
      const oldest = this.deletedMessageIds.values().next().value;
      if (oldest === undefined) break;
      this.deletedMessageIds.delete(oldest);
    }
  }
  public getMessages(id?: string | null): any[] | undefined {
    if (!id) return undefined;
    const key = id.toLowerCase();
    const list = this.messagesByChat.get(key);
    if (list) { this.messagesByChat.delete(key); this.messagesByChat.set(key, list); }
    return list;
  }
  public hasMore(id?: string | null): boolean { return id ? Boolean(this.hasMoreByChat.get(id.toLowerCase())) : false; }
  public isChatsStale(ttlMs = 30_000): boolean { return this.chatsFetchedAt === 0 || Date.now() - this.chatsFetchedAt >= ttlMs; }
  public isMessagesStale(id?: string | null, ttlMs = 60_000): boolean {
    const ts = id ? (this.messagesFetchedAt.get(id.toLowerCase()) || 0) : 0;
    return ts === 0 || Date.now() - ts >= ttlMs;
  }
  public needsMessagesSync(id?: string | null, ttlMs = 60_000): boolean {
    if (!id) return false;
    const key = id.toLowerCase();
    const list = this.messagesByChat.get(key);
    if (!list || this.isMessagesStale(key, ttlMs)) return true;
    const lastId = this.chats.get(key)?.last_message?.id;
    return Boolean(lastId && !list.some((m) => m?.id === lastId));
  }
  public invalidateMessages(chatId: string): void { if (chatId) this.messagesFetchedAt.delete(chatId.toLowerCase()); }

  public subscribeChats(l: Listener): () => void { return this.subject.subscribe('__chats__', l); }
  public subscribeChatsPagination(l: Listener): () => void { return this.subject.subscribe('__chats_pagination__', l); }
  public subscribeChat(id: string, l: Listener): () => void { return this.subject.subscribe(`chat:${id.toLowerCase()}`, l); }
  public subscribeMessages(id: string, l: Listener): () => void { return this.subject.subscribe(`msg:${id.toLowerCase()}`, l); }
  public subscribeTyping(id: string, l: Listener): () => void { return this.subject.subscribe(`typing:${id.toLowerCase()}`, l); }
  public subscribeAllTyping(l: Listener): () => void { return this.subject.subscribe('__typing__', l); }
  public subscribeUnreadCount(l: Listener): () => void { return this.subject.subscribe('__unread__', l); }
  public subscribeGlobal(l: Listener): () => void { return this.subject.subscribeGlobal(l); }

  public setChatsPagination(hasMore: boolean, nextCursor: string | null, isFirstPage: boolean): void {
    const normalizedMore = Boolean(hasMore);
    if (isFirstPage && this.chatsLoadedExtraPages && normalizedMore) return;
    if (isFirstPage && !normalizedMore) this.chatsLoadedExtraPages = false;
    else if (!isFirstPage) this.chatsLoadedExtraPages = true;
    const normalizedCursor = normalizedMore ? (nextCursor ?? null) : null;
    if (this.chatsHasMore === normalizedMore && this.chatsNextCursor === normalizedCursor) return;
    this.chatsHasMore = normalizedMore;
    this.chatsNextCursor = normalizedCursor;
    this.chatsPaginationCache = { hasMore: normalizedMore, nextCursor: normalizedCursor };
    this.subject.notify('__chats_pagination__');
  }

  public setUnreadCount(count: number): void {
    const next = Math.max(0, count);
    if (this.unreadCount === next) return;
    this.unreadCount = next;
    this.subject.notify('__unread__');
  }

  public markChatRead(chatId: string): number {
    if (!chatId) return 0;
    const key = chatId.toLowerCase();
    this.recentlyReadAt.set(key, Date.now());
    const prev = this.chats.get(key);
    const cleared = prev?.unread_count ? Number(prev.unread_count) : 0;
    const channels = ['__chats__'];
    if (prev && prev.unread_count) {
      this.chats.set(key, { ...prev, unread_count: 0 });
      this.rebuildChats();
      channels.push(`chat:${key}`);
    }
    if (this.unreadCount !== null && cleared > 0) {
      this.unreadCount = Math.max(0, this.unreadCount - cleared);
      channels.push('__unread__');
    }
    if (channels.length > 1) this.subject.notifyMany(channels);
    return cleared;
  }

  public setTyping(chatId: string, username: string, ttlMs = 4000): void {
    if (!chatId || !username) return;
    const key = chatId.toLowerCase();
    const existingTimer = this.typingTimers.get(key);
    if (existingTimer) clearTimeout(existingTimer);
    const unchanged = this.typingByChat.get(key) === username;
    this.typingByChat.set(key, username);
    this.typingTimers.set(key, setTimeout(() => this.clearTyping(key), ttlMs));
    if (unchanged) return;
    this.rebuildTyping();
    this.subject.notifyMany([`typing:${key}`, '__typing__']);
  }

  public clearTyping(chatId: string): void {
    if (!chatId) return;
    const key = chatId.toLowerCase();
    const existingTimer = this.typingTimers.get(key);
    if (existingTimer) { clearTimeout(existingTimer); this.typingTimers.delete(key); }
    if (!this.typingByChat.has(key)) return;
    this.typingByChat.delete(key);
    this.rebuildTyping();
    this.subject.notifyMany([`typing:${key}`, '__typing__']);
  }

  public ingestChats(items: any[], fetchedAt = Date.now(), markFetched = true): void {
    const parts: PublicUser[] = [];
    const touchedChannels: string[] = [];
    let listChanged = false;
    for (const c of items) {
      if (!c?.id) continue;
      const key = c.id.toLowerCase();
      if (!markFetched && this.chatsFetchedAt > 0 && this.chats.has(key)) continue;
      const prev = this.chats.get(key);
      const cachedMsgs = this.messagesByChat.get(key);
      const merged = mergeChatEntity(prev, c, markFetched, fetchedAt, cachedMsgs, this.recentlyReadAt.get(key), {
        localLastReceivedAt: this.getLocalReceivedAt(prev?.last_message?.id),
        isExistingLastDeleted: this.isMessageDeleted(prev?.last_message?.id),
        isIncomingLastDeleted: this.isMessageDeleted(c?.last_message?.id),
        messagesFetchedAt: this.messagesFetchedAt.get(key) ?? 0,
      });
      if (markFetched && isCachedMessagesOutOfSync(merged, cachedMsgs, fetchedAt)) this.messagesFetchedAt.delete(key);
      if (Array.isArray(merged.participants)) parts.push(...merged.participants);
      if (prev && areChatsEqual(prev, merged)) continue;
      this.chats.set(key, merged);
      touchedChannels.push(`chat:${key}`);
      listChanged = true;
    }
    if (parts.length > 0) userIdentityMap.ingest(parts, fetchedAt, false);
    if (markFetched) this.chatsFetchedAt = Math.max(this.chatsFetchedAt, fetchedAt);
    if (!listChanged) return;
    this.rebuildChats();
    if (this.chats.size > ChatIdentityMap.MAX_CHATS) {
      const keep = new Set(this.chatsCache.slice(0, ChatIdentityMap.MAX_CHATS).map((c) => c.id.toLowerCase()));
      for (const k of this.chats.keys()) if (!keep.has(k)) this.chats.delete(k);
      this.rebuildChats();
    }
    this.subject.notifyMany(['__chats__', ...touchedChannels]);
  }

  private commitMessages(key: string, next: any[], lastMsg: any | null | undefined, forceLast = false): void {
    const trimmed = next.length > ChatIdentityMap.MAX_MESSAGES_PER_THREAD ? next.slice(-ChatIdentityMap.MAX_MESSAGES_PER_THREAD) : next;
    const prevList = this.messagesByChat.get(key);
    const listChanged = !prevList || !areMessageArraysEqual(prevList, trimmed);
    this.messagesByChat.delete(key);
    this.messagesByChat.set(key, trimmed);
    while (this.messagesByChat.size > ChatIdentityMap.MAX_MESSAGE_THREADS) {
      const oldestKey = this.messagesByChat.keys().next().value;
      if (oldestKey === undefined) break;
      this.messagesByChat.delete(oldestKey); this.hasMoreByChat.delete(oldestKey); this.messagesFetchedAt.delete(oldestKey);
    }
    const channels: string[] = [];
    if (listChanged) channels.push(`msg:${key}`);
    if (lastMsg !== undefined && applyLastMessageToChat(this.chats, key, lastMsg, forceLast)) {
      this.rebuildChats();
      channels.push(`chat:${key}`, '__chats__');
    }
    if (channels.length > 0) this.subject.notifyMany(channels);
  }

  public ingestMessages(chatId: string, items: any[], mode: 'replace' | 'prepend' | 'append' = 'replace', fetchedAt = Date.now(), markFetched = true, hasMore?: boolean, updateLastMessage = true): void {
    const key = chatId.toLowerCase(), next = mergeMessagesList(this.messagesByChat.get(key) || [], items, mode);
    if (typeof hasMore === 'boolean') this.hasMoreByChat.set(key, hasMore);
    if (markFetched) this.messagesFetchedAt.set(key, Math.max(this.messagesFetchedAt.get(key) || 0, fetchedAt));
    const senders = items.map((m) => m?.sender).filter((s) => s?.username);
    if (senders.length > 0) userIdentityMap.ingest(senders, fetchedAt, false);
    const tail = updateLastMessage ? (next.length > 0 ? next[next.length - 1] : (markFetched && mode === 'replace' ? null : undefined)) : undefined;
    this.commitMessages(key, next, tail, markFetched && mode === 'replace');
  }

  public upsertMessage(chatId: string, msg: any, replaceId?: string): void {
    if (!msg?.id) return;
    if (this.isMessageDeleted(msg.id)) return;
    const key = chatId.toLowerCase();
    this.recordLocalReceived(msg.id);
    const forceLast = Boolean(replaceId && this.chats.get(key)?.last_message?.id === replaceId);
    const next = mergeMessagesList((this.messagesByChat.get(key) || []).filter((m) => m.id !== replaceId && m.id !== msg.id), [msg], 'append');
    this.commitMessages(key, next, next[next.length - 1] ?? msg, forceLast);
  }

  public receiveRealtimeMessage(msg: any, currentUserId?: string, isChatActive = false): boolean {
    if (!msg?.chat_id || !msg?.id) return false;
    const key = msg.chat_id.toLowerCase();
    const alreadyKnown = this.hasMessage(key, msg.id);
    if (msg.sender?.username) userIdentityMap.ingest([msg.sender], Date.now(), false);
    this.clearTyping(key);
    if (alreadyKnown) {
      const existingChat = this.chats.get(key);
      if (isChatActive && existingChat && (existingChat.unread_count ?? 0) > 0) {
        this.markChatRead(key);
      }
      return Boolean(existingChat);
    }
    this.recordLocalReceived(msg.id);
    this.deletedMessageIds.delete(msg.id);
    this.upsertMessage(key, msg);
    const existingChat = this.chats.get(key);
    if (!existingChat) return false;
    const inc = !isChatActive && msg.sender_id !== currentUserId ? 1 : 0;
    const nextUnread = isChatActive ? 0 : (existingChat.unread_count || 0) + inc;
    if ((existingChat.unread_count || 0) !== nextUnread || inc > 0) {
      this.chats.set(key, { ...existingChat, unread_count: nextUnread });
      if (inc > 0 && this.unreadCount !== null) this.unreadCount += inc;
      this.rebuildChats();
      this.subject.notifyMany([`chat:${key}`, '__chats__', ...(inc > 0 ? ['__unread__'] : [])]);
    }
    return true;
  }

  public removeMessage(chatId: string, msgId: string): void {
    const key = chatId.toLowerCase();
    this.markMessageDeleted(msgId);
    this.localMessageReceivedAt.delete(msgId);
    const prevList = this.messagesByChat.get(key) || [];
    const existedInList = prevList.some((m) => m.id === msgId);
    const isLastMsg = this.chats.get(key)?.last_message?.id === msgId;
    if (!existedInList && !isLastMsg) return;
    const next = prevList.filter((m) => m.id !== msgId);
    this.commitMessages(key, next, next[next.length - 1] ?? null, isLastMsg);
  }

  public patchChat(chatId: string, updater: (c: any) => any): void {
    const key = chatId.toLowerCase(), prev = this.chats.get(key);
    if (!prev) return;
    this.chats.set(key, updater(prev));
    this.rebuildChats();
    this.subject.notifyMany([`chat:${key}`, '__chats__']);
  }

  public syncParticipant(user: PublicUser): void {
    const changed = syncParticipantInStores(this.chats, this.messagesByChat, user);
    if (changed.includes('__chats__')) this.rebuildChats();
    if (changed.length > 0) this.subject.notifyMany(changed);
  }

  public exportSnapshot(): ChatSnapshot { return buildChatSnapshot(this.chatsCache, this.messagesByChat); }
  public hydrateSnapshot(data?: ChatSnapshot | null): void {
    hydrateChatMap(data, this.messagesByChat, (i, t, m) => this.ingestChats(i, t, m), (id, msgs, md, t, mk, hm, ul) => this.ingestMessages(id, msgs, md, t, mk, hm, ul));
  }
  public clear(): void {
    for (const timer of this.typingTimers.values()) clearTimeout(timer);
    this.typingTimers.clear(); this.typingByChat.clear(); this.typingCache = {};
    this.chats.clear(); this.chatsCache = []; this.messagesByChat.clear(); this.hasMoreByChat.clear();
    this.messagesFetchedAt.clear(); this.recentlyReadAt.clear(); this.localMessageReceivedAt.clear(); this.deletedMessageIds.clear();
    this.chatsHasMore = false; this.chatsNextCursor = null; this.chatsLoadedExtraPages = false;
    this.chatsPaginationCache = { hasMore: false, nextCursor: null };
    this.chatsFetchedAt = 0; this.unreadCount = null;
    this.subject.clear();
  }
}

export const chatIdentityMap = ChatIdentityMap.getInstance();
