import { QueryClient } from '@tanstack/react-query';
import { ClientSyncPayload } from '@oomfy/shared';
import { ApiClient } from '../services/api.js';
import { chatIdentityMap } from '../models/ChatIdentityMap.js';
import { clearUnreadInChatsQuery, runBounded, selectChatsNeedingMessageSync } from './chatSyncHelpers.js';
import { applyClientSyncPayload, applyRealtimeMessage } from './chatRealtimeHelpers.js';

interface FetchMessagesOptions { limit?: number; markRead?: boolean; force?: boolean; queryClient?: QueryClient | null; }
interface SyncOnEnterOptions { userId?: string; selectedChatId?: string | null; isViewActive: boolean; forceChats?: boolean; }

export class ChatController {
  private static inFlightChats: Promise<{ success: boolean; data: any[] }> | null = null;
  private static inFlightMessages = new Map<string, Promise<any[]>>();
  private static pendingMarkRead = new Set<string>();
  private static unreadEpoch = 0;

  private static syncUnreadQuery(queryClient?: QueryClient | null): void {
    if (!queryClient) return;
    const next = chatIdentityMap.getUnreadCount();
    if (next !== null) queryClient.setQueryData(['unread-messages-count'], { success: true, count: next });
    else queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
  }

  public static async fetchChats(queryClient?: QueryClient | null): Promise<{ success: boolean; data: any[] }> {
    if (this.inFlightChats) return this.inFlightChats;
    const req = (async () => {
      const fetchedAt = Date.now(), epoch = this.unreadEpoch;
      const res = await ApiClient.get<{ success: boolean; data: any[] }>('/chats');
      const list = Array.isArray(res?.data) ? res.data : [];
      chatIdentityMap.ingestChats(list, fetchedAt, true);
      if (queryClient) {
        queryClient.setQueryData(['chats'], res);
        if (list.length > 0 && list.every((c) => typeof c?.unread_count === 'number') && epoch === this.unreadEpoch) {
          const total = list.reduce((sum, c) => sum + Math.max(0, c.unread_count || 0), 0);
          chatIdentityMap.setUnreadCount(total);
          queryClient.setQueryData(['unread-messages-count'], { success: true, count: total });
        }
      }
      return res;
    })();
    this.inFlightChats = req;
    try { return await req; } finally { this.inFlightChats = null; }
  }

  public static async fetchUnreadCount(): Promise<{ success: boolean; count: number }> {
    const epoch = this.unreadEpoch;
    const res = await ApiClient.get<{ success: boolean; count: number }>('/chats/unread-count');
    if (typeof res?.count === 'number' && epoch === this.unreadEpoch) chatIdentityMap.setUnreadCount(res.count);
    return res;
  }

  public static async markChatAsRead(chatId: string, queryClient?: QueryClient | null): Promise<void> {
    if (!chatId) return;
    this.unreadEpoch += 1;
    chatIdentityMap.markChatRead(chatId);
    clearUnreadInChatsQuery(queryClient, chatId);
    this.syncUnreadQuery(queryClient);
    await ApiClient.post(`/chats/${chatId}/read`).then(() => this.syncUnreadQuery(queryClient)).catch(() => {});
  }

  public static async fetchMessages(chatId: string, options: FetchMessagesOptions = {}): Promise<any[]> {
    const { limit = 30, markRead = true, force = false, queryClient = null } = options;
    const key = chatId.toLowerCase();
    if (!force && !chatIdentityMap.needsMessagesSync(chatId)) {
      if (markRead && (chatIdentityMap.getChat(chatId)?.unread_count ?? 0) > 0) void this.markChatAsRead(chatId, queryClient);
      return chatIdentityMap.getMessages(chatId) || [];
    }
    if (markRead) this.pendingMarkRead.add(key);
    const existing = this.inFlightMessages.get(key);
    if (existing) return existing;

    const req = (async () => {
      const startedAt = Date.now(), queryMark = markRead ? '' : '&mark_read=false';
      const res = await ApiClient.get<{ success: boolean; data: any[] }>(`/chats/${chatId}/messages?limit=${limit}${queryMark}`);
      const list = (res?.data || []).filter((m: any) => m && typeof m === 'object' && m.id);
      const cached = chatIdentityMap.getMessages(chatId) || [];
      const pending = cached.filter((m) => m.deliveryState || new Date(m.created_at).getTime() > startedAt);
      chatIdentityMap.ingestMessages(chatId, list, 'replace', startedAt, true, list.length >= limit);
      pending.forEach((m) => chatIdentityMap.upsertMessage(chatId, m));
      if (this.pendingMarkRead.has(key)) {
        this.unreadEpoch += 1;
        chatIdentityMap.markChatRead(chatId);
        clearUnreadInChatsQuery(queryClient, chatId);
        if (!markRead) await ApiClient.post(`/chats/${chatId}/read`).catch(() => {});
        this.syncUnreadQuery(queryClient);
      }
      return chatIdentityMap.getMessages(chatId) || list;
    })();
    this.inFlightMessages.set(key, req);
    try { return await req; } finally { this.inFlightMessages.delete(key); this.pendingMarkRead.delete(key); }
  }

  public static async syncChatsOnViewEnter(queryClient: QueryClient, options: SyncOnEnterOptions): Promise<void> {
    if (!options.userId || !options.isViewActive) return;
    if (options.forceChats || chatIdentityMap.isChatsStale(1500)) await this.fetchChats(queryClient).catch(() => null);
    const chats = chatIdentityMap.getChats();
    if (options.selectedChatId && chatIdentityMap.needsMessagesSync(options.selectedChatId)) {
      void this.fetchMessages(options.selectedChatId, { markRead: true, force: true, queryClient }).catch(() => {});
    }
    const toSync = selectChatsNeedingMessageSync(chats, options.selectedChatId);
    if (toSync.length > 0) await runBounded(toSync, 3, (cid) => this.fetchMessages(cid, { markRead: false, force: true, queryClient }).then(() => {}));
  }

  public static async loadOlderMessages(chatId: string, oldestId: string, limit = 30): Promise<{ older: any[]; hasMore: boolean }> {
    const res = await ApiClient.get<{ success: boolean; data: any[] }>(`/chats/${chatId}/messages?limit=${limit}&older_id=${encodeURIComponent(oldestId)}&mark_read=false`);
    const older = (res?.data || []).filter((m: any) => m && typeof m === 'object' && m.id), hasMore = older.length >= limit;
    chatIdentityMap.ingestMessages(chatId, older, 'prepend', Date.now(), false, hasMore, false);
    return { older, hasMore };
  }

  public static async startPrivateChat(targetUsername: string, queryClient?: QueryClient | null): Promise<string | null> {
    const res = await ApiClient.post<{ success: boolean; chatId?: string; data?: { id: string } }>('/chats/start', { target_username: targetUsername });
    const cid = res.chatId || res.data?.id || null;
    if (cid) await (queryClient ? queryClient.refetchQueries({ queryKey: ['chats'] }) : this.fetchChats(null)).catch(() => {});
    return cid;
  }

  public static async sendMessage(chatId: string, body: any, tempId: string, queryClient?: QueryClient | null): Promise<any> {
    const res = await ApiClient.post<any>('/chats/messages', body);
    if (res?.data) chatIdentityMap.upsertMessage(chatId, res.data, tempId);
    queryClient?.invalidateQueries({ queryKey: ['chats'] });
    return res?.data ?? null;
  }

  public static async deleteMessage(chatId: string, msgId: string, queryClient?: QueryClient | null): Promise<void> {
    await ApiClient.delete(`/chats/messages/${msgId}`);
    chatIdentityMap.removeMessage(chatId, msgId);
    queryClient?.invalidateQueries({ queryKey: ['chats'] });
  }

  public static async sendNudge(chatId: string): Promise<number> {
    const res = await ApiClient.post<{ success: boolean; data?: { cooldownSeconds?: number } }>(`/chats/${chatId}/nudge`);
    return res.data?.cooldownSeconds ?? 15;
  }

  public static receiveRealtimeMessage(msg: any, userId: string | undefined, isChatActive: boolean, queryClient?: QueryClient | null) {
    return applyRealtimeMessage(msg, userId, isChatActive, queryClient, () => { this.unreadEpoch += 1; }, (qc) => this.syncUnreadQuery(qc));
  }
  public static receiveTyping(d: { chatId?: string; userId?: string; username?: string }, currentUserId?: string): void {
    if (d?.chatId && d.username && d.userId !== currentUserId) chatIdentityMap.setTyping(d.chatId, d.username);
  }
  public static receiveStopTyping(d: { chatId?: string; userId?: string }, currentUserId?: string): void {
    if (d?.chatId && d.userId !== currentUserId) chatIdentityMap.clearTyping(d.chatId);
  }
  public static receiveMessageDeleted(chatId: string, msgId: string, queryClient?: QueryClient | null): void {
    if (!chatId || !msgId) return;
    chatIdentityMap.removeMessage(chatId, msgId);
    queryClient?.invalidateQueries({ queryKey: ['chats'] });
  }
  public static reconcileClientSync(data: ClientSyncPayload, activeChatId: string | null | undefined, queryClient: QueryClient): boolean {
    return applyClientSyncPayload(data, activeChatId, queryClient, () => { this.unreadEpoch += 1; }, (qc) => this.fetchChats(qc));
  }
}
