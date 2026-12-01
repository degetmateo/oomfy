import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerSocketHandlers } from '../src/socket/SocketHandlers.js';
import { SocketGateway } from '../src/socket/SocketGateway.js';
import { MessageService } from '../src/services/chat/MessageService.js';
import { NotificationDispatcher } from '../src/services/notifications/NotificationDispatcher.js';
import { WebPushService } from '../src/services/notifications/WebPushService.js';
import { MongoChatRepository } from '../src/infrastructure/repositories/mongo/MongoChatRepository.js';
import { MongoBlockRepository } from '../src/infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoMessageRepository } from '../src/infrastructure/repositories/mongo/MongoMessageRepository.js';
import { MongoNotificationRepository } from '../src/infrastructure/repositories/mongo/MongoNotificationRepository.js';
import { NotificationIconHelper } from '../src/services/notifications/NotificationIconHelper.js';
import { ContentEmbedResolver } from '../src/services/publications/ContentEmbedResolver.js';

function createMockSocket(id: string, userId: string, username: string, authorizedRooms: string[] = []) {
  const handlers: Record<string, Function> = {};
  const socket: any = {
    id,
    user: { id: userId, username, sessionId: `sess-${id}` },
    rooms: new Set(authorizedRooms.map((r) => `chat:${r}`)),
    join: vi.fn(),
    to: vi.fn().mockReturnValue({ emit: vi.fn() }),
    emit: vi.fn(),
    on: (ev: string, fn: Function) => {
      handlers[ev] = fn;
    },
  };
  const userSockets = new Map<string, Set<string>>();
  registerSocketHandlers(socket, userSockets);
  return { socket, handlers };
}

describe('Push Notification Suppression via Socket Presence', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    SocketGateway.resetPresenceForTests();
    vi.spyOn(MongoMemberRepository, 'findById').mockResolvedValue(null);
  });

  it('suppresses chat message and chat mention push when recipient is actively viewing the chat on any device', async () => {
    const recipientSock = createMockSocket('s-rec-1', 'u-rec', 'bob', ['chat-1']);
    vi.spyOn(MongoChatRepository, 'isParticipant').mockImplementation(async (cid, uid) => cid === 'chat-1' && (uid === 'u-sender' || uid === 'u-rec'));
    vi.spyOn(MongoChatRepository, 'getChatParticipants').mockResolvedValue(['u-sender', 'u-rec']);
    vi.spyOn(MongoBlockRepository, 'isBlockedEitherWay').mockResolvedValue(false);
    vi.spyOn(MongoMemberRepository, 'findById').mockResolvedValue({ id: 'u-sender', username: 'alice', name: 'Alice', role: 'member', icon_url: null } as any);
    vi.spyOn(MongoMemberRepository, 'findByUsername').mockResolvedValue({ id: 'u-rec', username: 'bob', name: 'Bob', role: 'member' } as any);
    vi.spyOn(ContentEmbedResolver, 'resolveForContent').mockResolvedValue({ embeds: [], quotedPublication: null });
    vi.spyOn(MongoMessageRepository, 'insertMessage').mockResolvedValue({
      id: 'm-1', chat_id: 'chat-1', sender_id: 'u-sender', content: 'Hola @bob', created_at: new Date().toISOString(),
    } as any);
    vi.spyOn(MongoChatRepository, 'updateLastMessage').mockResolvedValue();
    vi.spyOn(NotificationIconHelper, 'resolveSenderIcon').mockResolvedValue('/icon.png');
    vi.spyOn(MongoNotificationRepository, 'create').mockResolvedValue({} as any);

    const socketChatSpy = vi.spyOn(SocketGateway, 'broadcastChatMessage').mockImplementation(() => {});
    const sendToUserSpy = vi.spyOn(SocketGateway, 'sendToUser').mockImplementation(() => {});
    const sendNotifSpy = vi.spyOn(SocketGateway, 'sendNotification').mockImplementation(() => {});
    const pushSpy = vi.spyOn(WebPushService, 'sendPushToUser').mockResolvedValue(0);

    // Recipient opens chat-1 on device 1
    await recipientSock.handlers['client:presence']({
      activeChatId: 'chat-1',
      viewingNotifications: false,
      visible: true,
    });

    await MessageService.sendMessage('chat-1', { id: 'u-sender', username: 'alice', name: 'Alice' }, 'Hola @bob');

    expect(socketChatSpy).toHaveBeenCalled();
    expect(sendToUserSpy).toHaveBeenCalledWith('u-rec', 'new_chat_message', expect.any(Object));
    expect(sendNotifSpy).toHaveBeenCalled();
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('sends chat push when recipient is viewing a different chat, is away (client:leave), or disconnects', async () => {
    const recipientSock = createMockSocket('s-rec-2', 'u-rec', 'bob', ['chat-1', 'chat-2']);
    vi.spyOn(MongoChatRepository, 'isParticipant').mockResolvedValue(true);
    vi.spyOn(MongoChatRepository, 'getChatParticipants').mockResolvedValue(['u-sender', 'u-rec']);
    vi.spyOn(MongoBlockRepository, 'isBlockedEitherWay').mockResolvedValue(false);
    vi.spyOn(MongoMemberRepository, 'findById').mockResolvedValue({ id: 'u-sender', username: 'alice', name: 'Alice', role: 'member', icon_url: null } as any);
    vi.spyOn(ContentEmbedResolver, 'resolveForContent').mockResolvedValue({ embeds: [], quotedPublication: null });
    vi.spyOn(MongoMessageRepository, 'insertMessage').mockResolvedValue({
      id: 'm-2', chat_id: 'chat-1', sender_id: 'u-sender', content: 'Hola', created_at: new Date().toISOString(),
    } as any);
    vi.spyOn(MongoChatRepository, 'updateLastMessage').mockResolvedValue();
    vi.spyOn(NotificationIconHelper, 'resolveSenderIcon').mockResolvedValue('/icon.png');
    vi.spyOn(SocketGateway, 'broadcastChatMessage').mockImplementation(() => {});
    vi.spyOn(SocketGateway, 'sendToUser').mockImplementation(() => {});
    const pushSpy = vi.spyOn(WebPushService, 'sendPushToUser').mockResolvedValue(1);

    // 1. Viewing chat-2 while message arrives in chat-1 -> push IS sent
    await recipientSock.handlers['client:presence']({ activeChatId: 'chat-2', visible: true });
    await MessageService.sendMessage('chat-1', { id: 'u-sender', username: 'alice', name: 'Alice' }, 'Hola');
    expect(pushSpy).toHaveBeenCalledTimes(1);

    // 2. Viewing chat-1, then goes away via client:leave -> push IS sent
    pushSpy.mockClear();
    await recipientSock.handlers['client:presence']({ activeChatId: 'chat-1', visible: true });
    await recipientSock.handlers['client:leave']({ activeChatId: 'chat-1', timestamp: Date.now() });
    await MessageService.sendMessage('chat-1', { id: 'u-sender', username: 'alice', name: 'Alice' }, 'Sigues ahí?');
    expect(pushSpy).toHaveBeenCalledTimes(1);

    // 3. Returns to chat-1, then disconnects -> push IS sent
    pushSpy.mockClear();
    await recipientSock.handlers['client:presence']({ activeChatId: 'chat-1', visible: true });
    recipientSock.handlers['disconnect']();
    await MessageService.sendMessage('chat-1', { id: 'u-sender', username: 'alice', name: 'Alice' }, 'Desconectado');
    expect(pushSpy).toHaveBeenCalledTimes(1);
  });

  it('suppresses notification push when user is viewing NotificationsView on any device, while still saving & emitting socket', async () => {
    const dev1 = createMockSocket('s-dev-1', 'u-rec', 'bob', []);
    const dev2 = createMockSocket('s-dev-2', 'u-rec', 'bob', []);

    vi.spyOn(NotificationIconHelper, 'resolveSenderIcon').mockResolvedValue('/icon.png');
    const createSpy = vi.spyOn(MongoNotificationRepository, 'create').mockResolvedValue({} as any);
    const sendNotifSpy = vi.spyOn(SocketGateway, 'sendNotification').mockImplementation(() => {});
    const pushSpy = vi.spyOn(WebPushService, 'sendPushToUser').mockResolvedValue(1);

    // Device 1 is away, Device 2 is actively viewing notifications
    await dev1.handlers['client:presence']({ viewingNotifications: false, visible: false });
    await dev2.handlers['client:presence']({ viewingNotifications: true, visible: true });

    await NotificationDispatcher.dispatch({
      recipientId: 'u-rec',
      sender: { id: 'u-sender', username: 'alice', name: 'Alice', role: 'member' },
      type: 'follow',
      push: { title: 'Alice te siguió', body: '@alice comenzó a seguirte', url: '/alice', category: 'follows' },
    });

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(sendNotifSpy).toHaveBeenCalledTimes(1);
    expect(pushSpy).not.toHaveBeenCalled();

    // Device 2 leaves notifications view -> push IS sent
    await dev2.handlers['client:presence']({ viewingNotifications: false, visible: true });
    await NotificationDispatcher.dispatch({
      recipientId: 'u-rec',
      sender: { id: 'u-sender', username: 'alice', name: 'Alice', role: 'member' },
      type: 'follow',
      push: { title: 'Alice te siguió', body: '@alice comenzó a seguirte', url: '/alice', category: 'follows' },
    });

    expect(pushSpy).toHaveBeenCalledTimes(1);
  });

  it('rejects unauthorized activeChatId in client:presence', async () => {
    const sock = createMockSocket('s-unauth', 'u-rec', 'bob', []);
    vi.spyOn(MongoChatRepository, 'isParticipant').mockResolvedValue(false);

    await sock.handlers['client:presence']({ activeChatId: 'secret-chat', visible: true });
    expect(SocketGateway.isUserViewingChat('u-rec', 'secret-chat')).toBe(false);
  });
});
