import { v7 as uuidv7 } from 'uuid';
import { MongoChatRepository } from '../../infrastructure/repositories/mongo/MongoChatRepository.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../errors/AppError.js';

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

    const existingChatId = await MongoChatRepository.findPrivateChat(requester.id, targetMember.id);
    if (existingChatId) {
      return { id: existingChatId, isNew: false };
    }

    const reqMember = await MongoMemberRepository.findById(requester.id);

    const newChat = await MongoChatRepository.createPrivateChat(
      uuidv7(),
      { id: requester.id, user_id: requester.id, username: requester.username, name: reqMember?.name || requester.name || requester.username, icon_url: reqMember?.icon_url || null },
      { id: targetMember.id, user_id: targetMember.id, username: targetMember.username, name: targetMember.name || targetMember.username, icon_url: targetMember.icon_url || null }
    );

    return { id: newChat.id, isNew: true };
  }

  public static async listUserChats(userId: string) {
    return MongoChatRepository.listUserChats(userId);
  }
}
