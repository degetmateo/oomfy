import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { SECURITY_HEADER_VALUES } from '@oomfy/shared';
import { corsOriginHandler } from '../config/CorsPolicy.js';
import { TokenService } from '../infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../services/auth/AuthSessionValidator.js';
import { registerSocketHandlers } from './SocketHandlers.js';

export class SocketGateway {
  private static io: Server | null = null;
  private static userSockets = new Map<string, Set<string>>();
  private static invisibleUsers = new Set<string>();
  private static awayTimestamps = new Map<string, number>();
  private static socketPresence = new Map<
    string,
    { userId: string; activeChatId: string | null; viewingNotifications: boolean; visible: boolean }
  >();

  public static setSocketPresence(
    socketId: string,
    userId: string,
    state: { activeChatId?: string | null; viewingNotifications?: boolean; visible?: boolean }
  ): void {
    if (!socketId || !userId) return;
    const prev = this.socketPresence.get(socketId);
    this.socketPresence.set(socketId, {
      userId,
      activeChatId:
        state.activeChatId !== undefined ? (state.activeChatId?.trim() || null) : (prev?.activeChatId ?? null),
      viewingNotifications:
        state.viewingNotifications !== undefined
          ? Boolean(state.viewingNotifications)
          : (prev?.viewingNotifications ?? false),
      visible: state.visible !== undefined ? Boolean(state.visible) : (prev?.visible ?? true),
    });
  }

  public static markSocketAway(socketId: string): void {
    const prev = this.socketPresence.get(socketId);
    if (prev) {
      this.socketPresence.set(socketId, { ...prev, visible: false });
    }
  }

  public static clearSocketPresence(socketId: string): void {
    this.socketPresence.delete(socketId);
  }

  public static clearUserPresence(userId: string): void {
    for (const [sid, entry] of this.socketPresence.entries()) {
      if (entry.userId === userId) this.socketPresence.delete(sid);
    }
  }

  public static isUserViewingChat(userId: string, chatId: string): boolean {
    const target = chatId?.trim().toLowerCase();
    if (!userId || !target) return false;
    for (const entry of this.socketPresence.values()) {
      if (
        entry.userId === userId &&
        entry.visible &&
        entry.activeChatId?.toLowerCase() === target
      ) {
        return true;
      }
    }
    return false;
  }

  public static isUserViewingNotifications(userId: string): boolean {
    if (!userId) return false;
    for (const entry of this.socketPresence.values()) {
      if (entry.userId === userId && entry.visible && entry.viewingNotifications) {
        return true;
      }
    }
    return false;
  }

  public static resetPresenceForTests(): void {
    this.socketPresence.clear();
  }

  public static recordUserLeave(userId: string, ts = Date.now()): void {
    this.awayTimestamps.set(userId, ts);
    if (this.awayTimestamps.size > 5000) {
      const first = this.awayTimestamps.keys().next().value;
      if (first !== undefined) this.awayTimestamps.delete(first);
    }
  }

  public static consumeUserLeave(userId: string): number | null {
    const ts = this.awayTimestamps.get(userId) ?? null;
    this.awayTimestamps.delete(userId);
    return ts;
  }

  public static initialize(server: HttpServer): void {
    this.io = new Server(server, { cors: { origin: corsOriginHandler, credentials: true } });
    (this.io as any).engine?.on('headers', (headers: Record<string, any>) => {
      Object.assign(headers, SECURITY_HEADER_VALUES);
    });
    this.io.use(async (socket, next) => {
      const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];
      if (!token) return next(new Error('Autenticación de socket requerida.'));
      try {
        (socket as any).user = await AuthSessionValidator.validate(TokenService.verifyAccessToken(token));
        next();
      } catch (err) {
        next(err instanceof Error ? err : new Error('Token de socket inválido.'));
      }
    });
    this.io.on('connection', (socket: Socket) => registerSocketHandlers(socket, this.userSockets));
  }

  public static disconnectUser(userId: string): void {
    this.io?.in(`user:${userId}`).disconnectSockets(true);
    this.userSockets.delete(userId);
    this.awayTimestamps.delete(userId);
    this.clearUserPresence(userId);
    this.broadcastOnlineMembersUpdated();
  }
  public static setUserInvisible(userId: string, invisible: boolean): void {
    if (invisible) this.invisibleUsers.add(userId);
    else this.invisibleUsers.delete(userId);
    this.broadcastOnlineMembersUpdated();
  }
  public static getOnlineUserIds(): string[] {
    return Array.from(this.userSockets.keys()).filter(
      (uid) => (this.userSockets.get(uid)?.size ?? 0) > 0 && !this.invisibleUsers.has(uid)
    );
  }
  public static isUserOnline(userId: string): boolean {
    return (this.userSockets.get(userId)?.size ?? 0) > 0 && !this.invisibleUsers.has(userId);
  }
  public static broadcastOnlineMembersUpdated(): void {
    this.io?.emit('online-members-updated');
  }
  public static disconnectSession(sessionId: string): void {
    if (this.io) {
      for (const [sid, sock] of this.io.sockets.sockets) {
        if ((sock as any).user?.sessionId === sessionId) this.clearSocketPresence(sid);
      }
    }
    this.io?.in(`session:${sessionId}`).disconnectSockets(true);
  }
  public static disconnectAllExcept(preserveSessionId?: string): void {
    if (!this.io) return;
    for (const [sid, sock] of this.io.sockets.sockets) {
      if (!preserveSessionId || (sock as any).user?.sessionId !== preserveSessionId) {
        this.clearSocketPresence(sid);
        sock.disconnect(true);
      }
    }
  }
  public static sendNotification(userId: string, notification: any): void {
    this.io?.to(`user:${userId}`).emit('notification', notification);
  }
  public static sendToUser(userId: string, event: string, data: any): void {
    this.io?.to(`user:${userId}`).emit(event, data);
  }
  public static broadcastChatMessage(chatId: string, message: any): void {
    this.io?.to(`chat:${chatId}`).emit('new-message', message);
  }
  public static broadcastPublicationInteraction(data: { postId: string; upvotes_count?: number; shares_count?: number }): void {
    this.io?.emit('publication-interaction-updated', data);
  }
  public static broadcastPollUpdated(postId: string, poll: any): void {
    this.io?.emit('publication-poll-updated', { postId, poll });
  }
  public static broadcastDeleteMessage(chatId: string, messageId: string, participants: string[] = []): void {
    this.io?.to(`chat:${chatId}`).emit('delete-message', { chatId, messageId });
    for (const p of participants) this.io?.to(`user:${p}`).emit('delete-message', { chatId, messageId });
  }
}
