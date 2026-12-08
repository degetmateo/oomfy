import { ChatPrivacy, ChatPrivacyDenyReason, PublicUser } from '@oomfy/shared';
import { ForbiddenError } from '../../errors/AppError.js';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoFollowRepository } from '../../infrastructure/repositories/mongo/MongoFollowRepository.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';

export interface CanMessageResult {
  allowed: boolean;
  reason?: ChatPrivacyDenyReason;
  message?: string;
}

const DENY_MESSAGES: Record<ChatPrivacyDenyReason, string> = {
  blocked: 'No puedes enviar mensajes a este usuario.',
  none: 'Este usuario no acepta mensajes privados en este momento.',
  following_only: 'Solo los usuarios a los que sigue pueden enviarle mensajes.',
};

function deny(reason: ChatPrivacyDenyReason, customMessage?: string): CanMessageResult {
  return { allowed: false, reason, message: customMessage || DENY_MESSAGES[reason] };
}

export class ChatPrivacyService {
  public static async evaluateForMember(
    senderId: string,
    recipient: Pick<PublicUser, 'id' | 'chat_privacy'>,
    precomputed?: { isBlocked?: boolean; recipientFollowsSender?: boolean }
  ): Promise<CanMessageResult> {
    if (!senderId || !recipient?.id || senderId === recipient.id) {
      return { allowed: true };
    }
    const isBlocked = precomputed?.isBlocked ?? (await MongoBlockRepository.isBlockedEitherWay(senderId, recipient.id));
    if (isBlocked) return deny('blocked');

    const policy: ChatPrivacy = recipient.chat_privacy || 'everyone';
    if (policy === 'none') return deny('none');
    if (policy === 'following') {
      const follows =
        precomputed?.recipientFollowsSender ?? (await MongoFollowRepository.isFollowing(recipient.id, senderId));
      if (!follows) return deny('following_only');
    }
    return { allowed: true };
  }

  public static async evaluateCanMessage(senderId: string, recipientId: string): Promise<CanMessageResult> {
    if (!senderId || !recipientId || senderId === recipientId) return { allowed: true };
    const recipient = await MongoMemberRepository.findById(recipientId);
    if (!recipient) return deny('none', 'Usuario no disponible.');
    return this.evaluateForMember(senderId, recipient);
  }

  public static async assertCanMessage(
    senderId: string,
    recipientOrId: string | Pick<PublicUser, 'id' | 'chat_privacy'>
  ): Promise<void> {
    const result =
      typeof recipientOrId === 'string'
        ? await this.evaluateCanMessage(senderId, recipientOrId)
        : await this.evaluateForMember(senderId, recipientOrId);
    if (!result.allowed) {
      throw new ForbiddenError(result.message || DENY_MESSAGES.blocked);
    }
  }

  public static async evaluateBatch(
    senderId: string,
    recipients: Array<Pick<PublicUser, 'id' | 'chat_privacy'>>
  ): Promise<Map<string, CanMessageResult>> {
    const results = new Map<string, CanMessageResult>();
    if (!senderId || recipients.length === 0) return results;

    const blockedIds = await MongoBlockRepository.getBlockedRelationIds(senderId);
    const followingPolicyIds = recipients
      .filter((r) => r.id !== senderId && !blockedIds.has(r.id) && r.chat_privacy === 'following')
      .map((r) => r.id);

    const followersOfSender =
      followingPolicyIds.length > 0
        ? await MongoFollowRepository.filterFollowers(senderId, followingPolicyIds)
        : new Set<string>();

    for (const r of recipients) {
      results.set(
        r.id,
        await this.evaluateForMember(senderId, r, {
          isBlocked: blockedIds.has(r.id),
          recipientFollowsSender: followersOfSender.has(r.id),
        })
      );
    }
    return results;
  }
}
