import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { Server } from '../src/Server.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';
import { CassandraChatRepository } from '../src/infrastructure/repositories/cassandra/CassandraChatRepository.js';
import { ChatPrivacyService } from '../src/services/chat/ChatPrivacyService.js';
import { ChatNudgeService } from '../src/services/chat/ChatNudgeService.js';
import { SocketGateway } from '../src/socket/SocketGateway.js';
import { ForbiddenError } from '../src/errors/AppError.js';

describe('Chat Nudge Endpoint & Service', () => {
  const server = new Server(5022);
  const sender = { id: uuidv7(), username: 'nudge_sender', name: 'Nudge Sender', email: 'ns@test.com', role: 'member' as const };
  const recipientId = uuidv7();
  const chatId = uuidv7();
  const senderToken = TokenService.generateAccessToken(sender);

  beforeEach(() => {
    vi.restoreAllMocks();
    ChatNudgeService.resetCooldownsForTests();
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (p) => p);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(server.app).post(`/chats/${chatId}/nudge`);
    expect(res.status).toBe(401);
  });

  it('rejects non-participants with 403', async () => {
    vi.spyOn(CassandraChatRepository, 'getChatParticipants').mockResolvedValue([uuidv7(), recipientId]);
    const res = await request(server.app)
      .post(`/chats/${chatId}/nudge`)
      .set('Authorization', `Bearer ${senderToken}`);
    expect(res.status).toBe(403);
  });

  it('rejects when recipient chat privacy forbids messaging (403)', async () => {
    vi.spyOn(CassandraChatRepository, 'getChatParticipants').mockResolvedValue([sender.id, recipientId]);
    vi.spyOn(ChatPrivacyService, 'assertCanMessage').mockRejectedValue(
      new ForbiddenError('Este usuario no acepta mensajes privados en este momento.')
    );

    const res = await request(server.app)
      .post(`/chats/${chatId}/nudge`)
      .set('Authorization', `Bearer ${senderToken}`);
    expect(res.status).toBe(403);
    expect(res.body.message).toContain('no acepta mensajes');
  });

  it('emits chat:nudge to recipient room and enforces 15s cooldown (429)', async () => {
    vi.spyOn(CassandraChatRepository, 'getChatParticipants').mockResolvedValue([sender.id, recipientId]);
    vi.spyOn(ChatPrivacyService, 'assertCanMessage').mockResolvedValue(undefined);
    const sendToUserSpy = vi.spyOn(SocketGateway, 'sendToUser').mockImplementation(() => {});

    const first = await request(server.app)
      .post(`/chats/${chatId}/nudge`)
      .set('Authorization', `Bearer ${senderToken}`);
    expect(first.status).toBe(200);
    expect(first.body.success).toBe(true);
    expect(first.body.data.cooldownSeconds).toBe(15);
    expect(sendToUserSpy).toHaveBeenCalledWith(
      recipientId,
      'chat:nudge',
      expect.objectContaining({
        chatId,
        senderId: sender.id,
        senderUsername: sender.username,
        senderName: sender.name,
      })
    );

    const second = await request(server.app)
      .post(`/chats/${chatId}/nudge`)
      .set('Authorization', `Bearer ${senderToken}`);
    expect(second.status).toBe(429);
    expect(second.body.message).toContain('antes de enviar otro zumbido');
  });
});
