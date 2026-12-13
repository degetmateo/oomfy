import { ChatMessage, LIMITS, Publication } from '@oomfy/shared';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { NotificationDispatcher } from '../notifications/NotificationDispatcher.js';
import { PublicationSnippetHelper } from './PublicationSnippetHelper.js';

export interface PublicationNotificationContext {
  unmentionedIds?: Set<string>;
  blockedIds?: Set<string>;
}

export class MentionNotificationHelper {
  public static extractMentionedUsernames(content: string | null | undefined): string[] {
    if (!content) return [];
    const seen = new Set<string>();
    const regex = /(?<![a-zA-Z0-9_.])@([a-zA-Z0-9_]{3,20})(?![a-zA-Z0-9_])/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      seen.add(match[1].toLowerCase());
      if (seen.size >= LIMITS.MENTIONS_PER_POST_MAX) break;
    }
    return Array.from(seen);
  }

  public static async notifyPublicationCreated(
    newPublication: Publication,
    targetPublication: Publication | null,
    pubType: string,
    user: { id: string; username: string; name: string; role: any },
    context?: PublicationNotificationContext
  ): Promise<void> {
    const targetAuthorId = targetPublication?.author?.id;
    const accumulated = pubType === 'reply' ? (newPublication.reply_mentions || []) : [];
    const usernames = this.extractMentionedUsernames(newPublication.content);
    if (!targetAuthorId && accumulated.length === 0 && usernames.length === 0) return;

    const notifiedIds = new Set<string>([user.id.toLowerCase()]);
    const unmentionedLower = new Set(Array.from(context?.unmentionedIds || [], (id) => id.toLowerCase()));
    const blockedRaw = context?.blockedIds ?? (MongoDatabase.isConnected() ? await MongoBlockRepository.getBlockedRelationIds(user.id) : new Set<string>());
    const blockedLower = new Set(Array.from(blockedRaw, (id) => id.toLowerCase()));
    const snippet = PublicationSnippetHelper.extractSnippet(newPublication);

    if (targetAuthorId) {
      const tid = targetAuthorId.toLowerCase();
      if (!notifiedIds.has(tid) && !blockedLower.has(tid) && !(pubType === 'reply' && unmentionedLower.has(tid))) {
        notifiedIds.add(tid);
        await NotificationDispatcher.dispatch({
          recipientId: targetAuthorId,
          sender: newPublication.author,
          type: pubType === 'quote' ? 'quote' : 'comment',
          targetPublicationId: newPublication.id,
          targetPublication: newPublication,
          push: {
            title: pubType === 'quote' ? `${user.name} te citó` : `${user.name} te respondió`,
            body: snippet,
            url: `/publication/${newPublication.id}`,
            category: pubType === 'quote' ? 'quotes' : 'replies',
          },
        });
      }
    }

    for (const m of accumulated) {
      const mid = m.id.toLowerCase();
      if (notifiedIds.has(mid) || blockedLower.has(mid) || unmentionedLower.has(mid)) continue;
      notifiedIds.add(mid);
      await NotificationDispatcher.dispatch({
        recipientId: m.id,
        sender: newPublication.author,
        type: 'mention',
        targetPublicationId: newPublication.id,
        targetPublication: newPublication,
        push: { title: `${user.name} te mencionó en una respuesta`, body: snippet, url: `/publication/${newPublication.id}`, category: 'mentions' },
      });
    }

    if (usernames.length === 0) return;
    const members = usernames.length === 1
      ? [await MongoMemberRepository.findByUsername(usernames[0])].filter((m): m is NonNullable<typeof m> => Boolean(m))
      : await MongoMemberRepository.findManyByUsernames(usernames);
    const byUname = new Map(members.map((m) => [m.username.toLowerCase(), m]));
    for (const uname of usernames) {
      const mentioned = byUname.get(uname);
      if (!mentioned) continue;
      const mid = mentioned.id.toLowerCase();
      if (notifiedIds.has(mid) || blockedLower.has(mid) || unmentionedLower.has(mid)) continue;
      notifiedIds.add(mid);
      await NotificationDispatcher.dispatch({
        recipientId: mentioned.id,
        sender: newPublication.author,
        type: 'mention',
        targetPublicationId: newPublication.id,
        targetPublication: newPublication,
        push: { title: `${user.name} te mencionó`, body: snippet, url: `/publication/${newPublication.id}`, category: 'mentions' },
      });
    }
  }

  public static async notifyChatMentions(
    message: ChatMessage,
    participants: string[],
    sender: { id: string; username: string; name: string; role: any; icon_url?: string | null; banner_url?: null }
  ): Promise<void> {
    const usernames = this.extractMentionedUsernames(message.content);
    if (usernames.length === 0) return;
    const participantSet = new Set(participants.map(String));
    const body = message.content?.trim().slice(0, 140) || 'Te mencionó en un mensaje';
    if (usernames.length === 1) {
      const mentioned = await MongoMemberRepository.findByUsername(usernames[0]);
      if (!mentioned || mentioned.id === sender.id || !participantSet.has(String(mentioned.id))) return;
      if (await MongoBlockRepository.isBlockedEitherWay(sender.id, mentioned.id)) return;
      await NotificationDispatcher.dispatch({
        recipientId: mentioned.id, sender, type: 'mention', targetPublicationId: null, sourceChatId: message.chat_id,
        push: { title: `${sender.name} te mencionó en un mensaje`, body, url: '/chats', category: 'mentions' },
      });
      return;
    }
    const [members, blockedRaw] = await Promise.all([
      MongoMemberRepository.findManyByUsernames(usernames),
      MongoBlockRepository.getBlockedRelationIds(sender.id),
    ]);
    const blockedLower = new Set(Array.from(blockedRaw, (id) => id.toLowerCase()));
    const byUname = new Map(members.map((m) => [m.username.toLowerCase(), m]));
    for (const uname of usernames) {
      const mentioned = byUname.get(uname);
      if (!mentioned || mentioned.id === sender.id || !participantSet.has(String(mentioned.id)) || blockedLower.has(mentioned.id.toLowerCase())) continue;
      await NotificationDispatcher.dispatch({
        recipientId: mentioned.id, sender, type: 'mention', targetPublicationId: null, sourceChatId: message.chat_id,
        push: { title: `${sender.name} te mencionó en un mensaje`, body, url: '/chats', category: 'mentions' },
      });
    }
  }
}
