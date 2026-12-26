import { io, Socket } from 'socket.io-client';
import { ClientPresencePayload } from '@oomfy/shared';
import { getSocketBaseUrl } from '../utils/apiBase.js';
import { getAccessToken } from './sessionTokenMemory.js';
import { ApiClient } from './api.js';

const MAX_TRACKED_CHATS = 20;

export class SocketClient {
  private static socket: Socket | null = null;
  private static lastAuthToken: string | null = null;
  private static joinedChatIds = new Set<string>();
  private static activeChatId: string | null = null;
  private static viewingNotifications = false;
  private static lastEmittedPresenceKey: string | null = null;
  private static lastAuthRetryAt = 0;
  private static globalSyncAttached = false;

  public static isDocumentFocused(): boolean {
    if (typeof document === 'undefined') return true;
    return document.visibilityState === 'visible' && (typeof document.hasFocus !== 'function' || document.hasFocus());
  }

  private static attachAuthErrorHandler(sock: Socket): void {
    if (typeof sock?.on !== 'function') return;
    sock.on('connect_error', (err: Error) => {
      const msg = String(err?.message || '').toLowerCase();
      if (
        !msg.includes('token') &&
        !msg.includes('expirado') &&
        !msg.includes('inválido') &&
        !msg.includes('sesión') &&
        !msg.includes('autenticación') &&
        !msg.includes('requerida') &&
        !msg.includes('unauthorized') &&
        !msg.includes('auth')
      ) {
        return;
      }
      const now = Date.now();
      if (now - this.lastAuthRetryAt < 5_000) return;
      this.lastAuthRetryAt = now;
      void ApiClient.refreshAccessToken().then((fresh) => {
        if (!this.socket) return;
        if (fresh) {
          this.lastAuthToken = fresh;
          if (!this.socket.connected) this.socket.connect();
        } else if (ApiClient.getLastRefreshStatus() === 'revoked' && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        }
      });
    });
  }

  public static getSocket(token?: string): Socket {
    const resolvedToken = token || getAccessToken();
    const prevToken = this.lastAuthToken;
    if (resolvedToken) this.lastAuthToken = resolvedToken;

    if (!this.socket) {
      this.socket = io(getSocketBaseUrl(), {
        auth: (cb: (data: { token: string | null }) => void) => cb({ token: getAccessToken() || this.lastAuthToken }),
        withCredentials: true,
        transports: ['websocket', 'polling'],
      });
      this.attachAuthErrorHandler(this.socket);
    } else if (resolvedToken && prevToken !== resolvedToken && !this.socket.connected) {
      this.socket.connect();
    }
    return this.socket;
  }

  public static trackChatRoom(chatId?: string | null): void {
    const trimmed = chatId?.trim();
    if (!trimmed) return;
    this.joinedChatIds.delete(trimmed);
    this.joinedChatIds.add(trimmed);
    while (this.joinedChatIds.size > MAX_TRACKED_CHATS) {
      const oldest = this.joinedChatIds.values().next().value;
      if (oldest === undefined) break;
      this.joinedChatIds.delete(oldest);
    }
  }

  public static setActiveChat(chatId: string | null): void {
    this.activeChatId = chatId?.trim() || null;
    if (this.activeChatId) this.trackChatRoom(this.activeChatId);
    this.emitPresence();
  }

  public static setViewingNotifications(viewing: boolean): void {
    const next = Boolean(viewing);
    if (this.viewingNotifications === next) return;
    this.viewingNotifications = next;
    this.emitPresence();
  }

  public static emitPresence(force = false, visibleOverride?: boolean, focusedOverride?: boolean): void {
    if (!this.socket?.connected) return;
    const visible = visibleOverride !== undefined ? Boolean(visibleOverride) : typeof document === 'undefined' || document.visibilityState === 'visible';
    const focused = !visible ? false : (focusedOverride !== undefined ? Boolean(focusedOverride) : this.isDocumentFocused());
    const payload: ClientPresencePayload = {
      activeChatId: this.activeChatId,
      viewingNotifications: this.viewingNotifications,
      visible,
      focused,
    };
    const key = `${payload.activeChatId ?? ''}|${payload.viewingNotifications ? 1 : 0}|${payload.visible ? 1 : 0}|${payload.focused ? 1 : 0}`;
    if (!force && this.lastEmittedPresenceKey === key) return;
    this.lastEmittedPresenceKey = key;
    this.socket.emit('client:presence', payload);
  }

  public static getActiveChatId(): string | null { return this.activeChatId; }
  public static isViewingNotifications(): boolean { return this.viewingNotifications; }
  public static getTrackedChatIds(): string[] { return Array.from(this.joinedChatIds); }
  public static isConnected(): boolean { return Boolean(this.socket?.connected); }
  public static setGlobalSyncAttached(attached: boolean): void { this.globalSyncAttached = attached; }
  public static isGlobalSyncAttached(): boolean { return this.globalSyncAttached; }

  public static disconnect(): void {
    this.lastAuthToken = null;
    this.joinedChatIds.clear();
    this.activeChatId = null;
    this.viewingNotifications = false;
    this.lastEmittedPresenceKey = null;
    this.globalSyncAttached = false;
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
}
