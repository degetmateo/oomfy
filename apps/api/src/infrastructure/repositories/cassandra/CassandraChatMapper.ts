import { ChatMessage } from '@oomfy/shared';
import { PublicationMapper } from '../mongo/PublicationMapper.js';
import {
  ChatLastMessage, ChatParticipant, ChatRecord, InsertMessageInput, StoredMessageDoc, StoredMessageMediaMeta,
} from '../chat/ChatRepositoryTypes.js';
import { CassandraChatHelper } from './CassandraChatHelper.js';

export class CassandraChatMapper {
  public static mapChatRow(row: Record<string, any>, memberMap?: Map<string, any>): ChatRecord {
    const rawParticipants = CassandraChatHelper.parseJsonSafe<ChatParticipant[]>(row.participants_json, []);
    const participants = rawParticipants.map((p) => {
      const pid = String(p.id || p.user_id);
      const live = memberMap?.get(pid) || (p.username ? memberMap?.get(p.username.toLowerCase()) : undefined);
      return {
        id: pid, user_id: String(p.user_id || pid), username: live?.username || p.username,
        name: live?.name || p.name, icon_url: live !== undefined ? live.icon_url : (p.icon_url ?? null),
      };
    });
    const rawLast = CassandraChatHelper.parseJsonSafe<ChatLastMessage | null>(row.last_message_json, null);
    const rawUpdatedIso = CassandraChatHelper.toIsoString(row.updated_at);
    const lastCreatedIso = rawLast?.created_at ? CassandraChatHelper.toIsoString(rawLast.created_at) : null;
    const updatedAt = lastCreatedIso && Date.parse(lastCreatedIso) > Date.parse(rawUpdatedIso) ? lastCreatedIso : rawUpdatedIso;
    return {
      id: String(row.chat_id), type: row.type === 'group' ? 'group' : 'private',
      participant_ids: Array.isArray(row.participant_ids) ? row.participant_ids.map(String) : [],
      participants, last_message: rawLast ? { ...rawLast, id: String(rawLast.id), sender_id: String(rawLast.sender_id) } : null,
      created_at: CassandraChatHelper.toIsoString(row.created_at), updated_at: updatedAt,
    };
  }

  public static mapMessageRow(row: Record<string, any>, memberMap?: Map<string, any>, includeMediaMeta = false): StoredMessageDoc {
    const rawSender = CassandraChatHelper.parseJsonSafe<Record<string, any>>(row.sender_json, { id: row.sender_id });
    const senderId = String(rawSender?.id || row.sender_id);
    const live = memberMap?.get(senderId) || (rawSender?.username ? memberMap?.get(String(rawSender.username).toLowerCase()) : undefined);
    const replyTo = CassandraChatHelper.parseJsonSafe<ChatMessage['reply_to']>(row.reply_to_json, null);
    const rawEmbeds = CassandraChatHelper.parseJsonSafe<any[]>(row.embeds_json, []);
    const rawQuote = CassandraChatHelper.parseJsonSafe<any>(row.quoted_publication_json, null);
    const createdAt = CassandraChatHelper.toIsoString(row.created_at);
    const mapped: StoredMessageDoc = {
      id: String(row.message_id), chat_id: String(row.chat_id), sender_id: String(row.sender_id),
      sender: {
        ...rawSender, id: senderId, username: live?.username || rawSender?.username || 'usuario',
        name: live?.name || rawSender?.name || 'Usuario', icon_url: live !== undefined ? live.icon_url : (rawSender?.icon_url ?? null),
      } as ChatMessage['sender'],
      content: typeof row.content === 'string' ? row.content : '',
      reply_to: replyTo ? { ...replyTo, id: String(replyTo.id) } : null,
      reply_to_id: row.reply_to_id ? String(row.reply_to_id) : null,
      media_urls: Array.isArray(row.media_urls) ? row.media_urls.map(String) : [],
      gif_url: row.gif_url ? String(row.gif_url) : null,
      embeds: PublicationMapper.sanitizeEmbeds(rawEmbeds),
      quoted_publication: rawQuote ? PublicationMapper.toDomain(rawQuote) : null,
      status: row.status === 'seen' ? 'seen' : 'sent',
      created_at: createdAt, updated_at: row.updated_at ? CassandraChatHelper.toIsoString(row.updated_at) : createdAt,
    };
    if (includeMediaMeta) mapped.media_meta = CassandraChatHelper.parseJsonSafe<StoredMessageMediaMeta[]>(row.media_meta_json, []);
    return mapped;
  }

  public static buildMessagePersistence(data: InsertMessageInput) {
    const now = data.created_at ? CassandraChatHelper.toIsoString(data.created_at) : new Date().toISOString();
    const updated = data.updated_at ? CassandraChatHelper.toIsoString(data.updated_at) : now;
    const nowDate = new Date(now), updatedDate = new Date(updated);
    const sortKey = CassandraChatHelper.buildSortKey(now, data.id);
    const sanitizedEmbeds = PublicationMapper.sanitizeEmbeds(data.embeds);
    const domainQuote = data.quoted_publication ? PublicationMapper.stripViewerFlags(PublicationMapper.toDomain(data.quoted_publication)) : null;
    const quotedPubId = domainQuote?.id ? String(domainQuote.id) : null;
    const senderObj = { ...data.sender, id: String(data.sender_id) };
    const status: 'sent' | 'seen' = data.status === 'seen' ? 'seen' : 'sent';
    const mediaUrls = Array.isArray(data.media_urls) ? data.media_urls : [];
    const replyTo = data.reply_to ? { ...data.reply_to, id: String(data.reply_to.id) } : null;

    const byChatRow = {
      chat_id: data.chat_id, sort_key: sortKey, message_id: data.id, sender_id: data.sender_id,
      sender_json: JSON.stringify(senderObj), content: data.content || '', reply_to_id: data.reply_to_id || null,
      reply_to_json: replyTo ? JSON.stringify(replyTo) : null, media_urls: mediaUrls,
      media_meta_json: data.media_meta?.length ? JSON.stringify(data.media_meta) : null,
      gif_url: data.gif_url || null, embeds_json: JSON.stringify(sanitizedEmbeds),
      quoted_publication_id: quotedPubId, quoted_publication_json: domainQuote ? JSON.stringify(domainQuote) : null,
      status, created_at: nowDate, updated_at: updatedDate,
    };
    const publicMessage: ChatMessage = {
      id: data.id, chat_id: data.chat_id, sender_id: data.sender_id, sender: senderObj as ChatMessage['sender'],
      content: data.content || '', reply_to: replyTo, reply_to_id: data.reply_to_id || null,
      media_urls: mediaUrls, gif_url: data.gif_url || null, embeds: sanitizedEmbeds,
      quoted_publication: domainQuote, status, created_at: now, updated_at: updated,
    };
    return { nowDate, sortKey, quotedPubId, status, byChatRow, publicMessage };
  }
}
