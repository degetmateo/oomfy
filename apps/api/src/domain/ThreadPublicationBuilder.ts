import { v7 as uuidv7 } from 'uuid';
import {
  AuthorSnapshot,
  CreateThreadResponse,
  MediaItem,
  Publication,
  PublicationEmbed,
  PublicationPoll,
  PublicationTopic,
} from '@oomfy/shared';
import { PublicationMapper } from '../infrastructure/repositories/mongo/PublicationMapper.js';
import { PollMapper } from '../infrastructure/repositories/mongo/PollMapper.js';

export interface BuiltThreadItemInput {
  content: string;
  images: MediaItem[];
  embeds: PublicationEmbed[];
  poll: PublicationPoll | null;
  topics: PublicationTopic[];
}

export class ThreadPublicationBuilder {
  public static buildChain(params: {
    author: AuthorSnapshot;
    rootType: 'default' | 'reply' | 'quote';
    targetPublication: Publication | null;
    items: BuiltThreadItemInput[];
  }): Publication[] {
    const baseMs = Date.now();
    const { author, rootType, targetPublication, items } = params;
    const publications: Publication[] = [];

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const isFirst = i === 0;
      const prev = isFirst ? null : publications[i - 1];
      const first = isFirst ? null : publications[0];

      const parentId = isFirst ? (targetPublication?.id || null) : prev!.id;
      const rootId = isFirst
        ? (rootType === 'reply' && targetPublication ? (targetPublication.root_publication_id || targetPublication.id) : null)
        : (first!.root_publication_id || first!.id);
      const threadIds = isFirst
        ? (rootType === 'reply' && targetPublication ? [...(targetPublication.thread_ids || []), targetPublication.id] : [])
        : [...(prev!.thread_ids || []), prev!.id];

      publications.push({
        id: uuidv7(),
        author,
        type: isFirst ? rootType : 'reply',
        content: item.content || null,
        created_at: new Date(baseMs + i).toISOString(),
        parent_publication_id: parentId,
        root_publication_id: rootId,
        thread_ids: threadIds,
        images: item.images,
        embeds: item.embeds,
        poll: item.poll,
        topics: item.topics,
        views_count: 0,
        upvotes_count: 0,
        shares_count: 0,
        quotes_count: 0,
        comments_count: i < items.length - 1 ? 1 : 0,
        target_publication: isFirst ? targetPublication : null,
      });
    }

    return publications;
  }

  public static projectResponse(
    publications: Publication[],
    targetPublication: Publication | null,
    didIncrementQuote: boolean
  ): CreateThreadResponse {
    const sanitized = publications.map((pub, idx) => ({
      ...pub,
      images: PublicationMapper.sanitizeImages(pub.images),
      ...(pub.poll ? { poll: PollMapper.projectForViewer(pub.poll, null) } : {}),
      target_publication: idx === 0 && targetPublication
        ? {
            ...targetPublication,
            images: PublicationMapper.sanitizeImages(targetPublication.images),
            ...(didIncrementQuote ? { quotes_count: Math.max(0, targetPublication.quotes_count || 0) + 1, is_quoted: true } : {}),
          }
        : null,
    }));

    const root: Publication = {
      ...sanitized[0],
      author_thread_preview: sanitized.slice(1, 3),
      author_thread_remaining_count: Math.max(0, sanitized.length - 3),
    };

    return { root, publications: sanitized };
  }
}
