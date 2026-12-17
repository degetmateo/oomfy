import { CassandraChatRepository } from '../../infrastructure/repositories/cassandra/CassandraChatRepository.js';
import { CassandraChatHelper } from '../../infrastructure/repositories/cassandra/CassandraChatHelper.js';
import { CassandraMessageRepository } from '../../infrastructure/repositories/cassandra/CassandraMessageRepository.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../errors/AppError.js';
import { ChatPrivacyService } from './ChatPrivacyService.js';

export class ChatService {
  public static async getOrCreatePrivateChat(requester: { id: string; username: string; name: string }, targetUsername: string) {
    const cleanTarget = targetUsername.trim().toLowerCase();
    const targetMember = await MongoMemberRepository.findByUsername(cleanTarget);
    if (!targetMember) {
      throw new NotFoundError(`El usuario @${cleanTarget} no existe o no está disponible.`);
    }

    if (targetMember.id === requester.id) {
      throw new BadRequestError('No puedes iniciar un chat contigo mismo.');
    }
    if (await MongoBlockRepository.isBlockedEitherWay(requester.id, targetMember.id)) {
      throw new ForbiddenError('No puedes enviar mensajes a este usuario.');
    }

    const existingChatId = await CassandraChatRepository.findPrivateChat(requester.id, targetMember.id);
    if (existingChatId) {
      return { id: existingChatId, isNew: false };
    }

    await ChatPrivacyService.assertCanMessage(requester.id, targetMember);

    const reqMember = await MongoMemberRepository.findById(requester.id);

    const newChat = await CassandraChatRepository.createPrivateChat(
      CassandraChatHelper.buildPrivateChatId(requester.id, targetMember.id),
      { id: requester.id, user_id: requester.id, username: requester.username, name: reqMember?.name || requester.name || requester.username, icon_url: reqMember?.icon_url || null },
      { id: targetMember.id, user_id: targetMember.id, username: targetMember.username, name: targetMember.name || targetMember.username, icon_url: targetMember.icon_url || null }
    );

    return { id: newChat.id, isNew: true };
  }

  public static async listUserChats(userId: string) {
    const chats = await CassandraChatRepository.listUserChats(userId);
    if (chats.length === 0) return chats;
    const peerIds = Array.from(
      new Set(
        chats
          .filter((c) => c.type === 'private')
          .map((c) => c.participant_ids.find((pid) => pid !== userId))
          .filter((id): id is string => Boolean(id))
      )
    );
    const [peers, unreadMap] = await Promise.all([
      peerIds.length > 0 ? MongoMemberRepository.findManyByIds(peerIds) : Promise.resolve([]),
      CassandraMessageRepository.countUnreadByChat(userId).catch(() => new Map<string, number>()),
    ]);
    const permMap = peers.length > 0 ? await ChatPrivacyService.evaluateBatch(userId, peers) : new Map();

    return chats.map((chat) => {
      const unread_count = unreadMap.get(chat.id) ?? 0;
      if (chat.type !== 'private') return { ...chat, unread_count, can_message: true, cannot_message_reason: null };
      const peerId = chat.participant_ids.find((pid) => pid !== userId);
      const perm = peerId ? permMap.get(peerId) : undefined;
      return {
        ...chat,
        unread_count,
        can_message: perm ? perm.allowed : true,
        cannot_message_reason: perm && !perm.allowed ? (perm.message || null) : null,
      };
    });
  }
}
