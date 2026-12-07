import { Publication } from '@oomfy/shared';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { NotificationDispatcher } from '../notifications/NotificationDispatcher.js';
import { MentionNotificationHelper } from './MentionNotificationHelper.js';
import { PublicationSnippetHelper } from './PublicationSnippetHelper.js';

export class ThreadNotificationHelper {
  public static async notifyThreadCreated(
    publications: Publication[],
    targetPublication: Publication | null,
    rootType: 'default' | 'reply' | 'quote',
    user: { id: string; username: string; name: string; role: any }
  ): Promise<void> {
    if (publications.length === 0) return;
    const rootPub = publications[0];
    const notifiedIds = new Set<string>([user.id]);

    if (targetPublication && targetPublication.author?.id && !notifiedIds.has(targetPublication.author.id)) {
      notifiedIds.add(targetPublication.author.id);
      await NotificationDispatcher.dispatch({
        recipientId: targetPublication.author.id,
        sender: rootPub.author,
        type: rootType === 'quote' ? 'quote' : 'comment',
        targetPublicationId: rootPub.id,
        targetPublication: rootPub,
        push: {
          title: rootType === 'quote' ? `${user.name} te citó` : `${user.name} te respondió`,
          body: PublicationSnippetHelper.extractSnippet(rootPub),
          url: `/publication/${rootPub.id}`,
          category: rootType === 'quote' ? 'quotes' : 'replies',
        },
      });
    }

    const seenUsernames = new Set<string>();
    for (const pub of publications) {
      for (const uname of MentionNotificationHelper.extractMentionedUsernames(pub.content)) {
        if (seenUsernames.has(uname)) continue;
        seenUsernames.add(uname);
        const mentioned = await MongoMemberRepository.findByUsername(uname);
        if (!mentioned || notifiedIds.has(mentioned.id)) continue;
        if (await MongoBlockRepository.isBlockedEitherWay(user.id, mentioned.id)) continue;
        notifiedIds.add(mentioned.id);

        await NotificationDispatcher.dispatch({
          recipientId: mentioned.id,
          sender: pub.author,
          type: 'mention',
          targetPublicationId: pub.id,
          targetPublication: pub,
          push: {
            title: `${user.name} te mencionó`,
            body: PublicationSnippetHelper.extractSnippet(pub),
            url: `/publication/${pub.id}`,
            category: 'mentions',
          },
        });
      }
    }
  }
}
