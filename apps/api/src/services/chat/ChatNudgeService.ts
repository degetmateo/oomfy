import { ChatNudgeEventPayload } from '@oomfy/shared';
import { ForbiddenError, TooManyRequestsError } from '../../errors/AppError.js';
import { CassandraChatRepository } from '../../infrastructure/repositories/cassandra/CassandraChatRepository.js';
import { SocketGateway } from '../../socket/SocketGateway.js';
import { ChatPrivacyService } from './ChatPrivacyService.js';

export class ChatNudgeService {
  public static readonly COOLDOWN_MS = 15_000;
  private static cooldowns = new Map<string, number>();

  public static resetCooldownsForTests(): void {
    this.cooldowns.clear();
  }

  private static pruneOldEntries(now: number): void {
    if (this.cooldowns.size <= 5000) return;
    for (const [key, ts] of this.cooldowns.entries()) {
      if (now - ts >= this.COOLDOWN_MS) this.cooldowns.delete(key);
    }
  }

  public static async sendNudge(
    chatId: string,
    sender: { id: string; username: string; name: string }
  ): Promise<{ cooldownSeconds: number; payload: ChatNudgeEventPayload }> {
    const participants = await CassandraChatRepository.getChatParticipants(chatId);
    if (!participants.includes(sender.id)) {
      throw new ForbiddenError('No tienes permisos para acceder a este chat.');
    }

    const recipients = participants.filter((p) => p !== sender.id);
    for (const recipientId of recipients) {
      await ChatPrivacyService.assertCanMessage(sender.id, recipientId);
    }

    const now = Date.now();
    const cooldownKey = `${sender.id}:${chatId}`;
    const lastSent = this.cooldowns.get(cooldownKey) || 0;
    const elapsed = now - lastSent;
    if (lastSent > 0 && elapsed < this.COOLDOWN_MS) {
      const retryAfterSeconds = Math.max(1, Math.ceil((this.COOLDOWN_MS - elapsed) / 1000));
      throw new TooManyRequestsError(`Espera ${retryAfterSeconds}s antes de enviar otro zumbido.`);
    }

    this.pruneOldEntries(now);
    this.cooldowns.set(cooldownKey, now);

    const payload: ChatNudgeEventPayload = {
      chatId,
      senderId: sender.id,
      senderUsername: sender.username,
      senderName: sender.name || sender.username,
      createdAt: new Date(now).toISOString(),
    };

    for (const recipientId of recipients) {
      SocketGateway.sendToUser(recipientId, 'chat:nudge', payload);
    }

    return { cooldownSeconds: Math.round(this.COOLDOWN_MS / 1000), payload };
  }
}
