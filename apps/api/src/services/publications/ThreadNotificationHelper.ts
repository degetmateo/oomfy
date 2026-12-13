import { Publication } from '@oomfy/shared';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { NotificationDispatcher } from '../notifications/NotificationDispatcher.js';
import { MentionNotificationHelper, PublicationNotificationContext } from './MentionNotificationHelper.js';
import { PublicationSnippetHelper } from './PublicationSnippetHelper.js';

export class ThreadNotificationHelper {
  public static async notifyThreadCreated(
    publications: Publication[],
    targetPublication: Publication | null,
    rootType: 'default' | 'reply' | 'quote',
    user: { id: string; username: string; name: string; role: any },
    context?: PublicationNotificationContext
  ): Promise<void> {
    if (publications.length === 0) return;
    const rootPub = publications[0];
    const notifiedIds = new Set<string>([user.id.toLowerCase()]);
    const unmentionedLower = new Set(Array.from(context?.unmentionedIds || [], (id) => id.toLowerCase()));
    const blockedRaw = context?.blockedIds ?? (MongoDatabase.isConnected() ? await MongoBlockRepository.getBlockedRelationIds(user.id) : new Set<string>());
    const blockedLower = new Set(Array.from(blockedRaw, (id) => id.toLowerCase()));

    const targetAuthorId = targetPublication?.author?.id;
    if (targetAuthorId) {
      const tid = targetAuthorId.toLowerCase();
      if (!notifiedIds.has(tid) && !blockedLower.has(tid) && !(rootType === 'reply' && unmentionedLower.has(tid))) {
        notifiedIds.add(tid);
        await NotificationDispatcher.dispatch({
          recipientId: targetAuthorId,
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
    }

    for (const pub of publications) {
      if (pub.type !== 'reply' || !pub.reply_mentions?.length) continue;
      for (const m of pub.reply_mentions) {
        const mid = m.id.toLowerCase();
        if (notifiedIds.has(mid) || blockedLower.has(mid) || unmentionedLower.has(mid)) continue;
        notifiedIds.add(mid);
        await NotificationDispatcher.dispatch({
          recipientId: m.id,
          sender: pub.author,
          type: 'mention',
          targetPublicationId: pub.id,
          targetPublication: pub,
          push: {
            title: `${user.name} te mencionó en una respuesta`,
            body: PublicationSnippetHelper.extractSnippet(pub),
            url: `/publication/${pub.id}`,
            category: 'mentions',
          },
        });
      }
    }

    const allUsernames = Array.from(
      new Set(publications.flatMap((pub) => MentionNotificationHelper.extractMentionedUsernames(pub.content)))
    );
    if (allUsernames.length === 0) return;
    const members = await MongoMemberRepository.findManyByUsernames(allUsernames);
    const byUname = new Map(members.map((m) => [m.username.toLowerCase(), m]));

    for (const pub of publications) {
      for (const uname of MentionNotificationHelper.extractMentionedUsernames(pub.content)) {
        const mentioned = byUname.get(uname);
        if (!mentioned) continue;
        const mid = mentioned.id.toLowerCase();
        if (notifiedIds.has(mid) || blockedLower.has(mid) || unmentionedLower.has(mid)) continue;
        notifiedIds.add(mid);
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
