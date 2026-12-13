import { Publication, PublicationTopic, MediaItem } from '@oomfy/shared';
import { MongoIdHelper } from './MongoIdHelper.js';
import { PollMapper } from './PollMapper.js';
import { PublicationMediaSanitizer, normalizeAssetUrl } from './PublicationMediaSanitizer.js';

function mapTopics(rawTopics: any): PublicationTopic[] {
  if (!Array.isArray(rawTopics)) return [];
  return rawTopics
    .filter((t) => t && typeof t.slug === 'string')
    .map((t) => ({
      topic_id: t.topic_id ? String(t.topic_id) : '',
      slug: String(t.slug),
      confidence: typeof t.confidence === 'number' ? t.confidence : 0,
    }));
}

export class PublicationMapper {
  public static stripViewerFlags(pub: Publication): Publication {
    const clean: Record<string, any> = { ...pub };
    delete clean.is_upvoted;
    delete clean.is_shared;
    delete clean.is_quoted;
    delete clean.is_bookmarked;
    delete clean.metrics;
    delete clean.unmentioned_usernames;
    delete clean.is_unmentioned_in_thread;
    if (clean.poll) clean.poll = PollMapper.stripViewerFlags(clean.poll);
    if (clean.target_publication && typeof clean.target_publication === 'object') {
      clean.target_publication = PublicationMapper.stripViewerFlags(clean.target_publication);
    }
    return clean as Publication;
  }

  public static toDomain(doc: any): Publication {
    const rawId = doc._id ? doc._id.toString() : doc.id;
    const authorRawId = doc.author?._id ? doc.author._id.toString() : (doc.author?.id ? doc.author.id.toString() : '');
    const authorUsername = doc.author?.username || 'anonymous';
    const dynamicIcon = authorUsername !== 'anonymous' ? `/members/${authorUsername}/icon` : null;
    const storedIcon = normalizeAssetUrl(doc.author?.icon_url !== undefined ? doc.author.icon_url : doc.author?.icon?.url);
    const storedBanner = normalizeAssetUrl(doc.author?.banner_url !== undefined ? doc.author.banner_url : doc.author?.banner?.url);
    const hasExplicitNullIcon = doc.author && (doc.author.icon_url === null || doc.author.icon === null);
    const parentId = doc.parent_publication_id
      ? doc.parent_publication_id.toString()
      : (doc.target_publication_id ? doc.target_publication_id.toString() : null);
    const rootId = doc.root_publication_id ? doc.root_publication_id.toString() : null;

    const upvotesCount = Math.max(0, doc.upvote_count || 0, doc.upvotes_count || 0);
    const sharesCount = Math.max(0, doc.share_count || 0, doc.shares_count || 0);
    const quotesCount = Math.max(0, doc.quote_count || 0, doc.quotes_count || 0);
    const commentsCount = Math.max(0, doc.comment_count || 0, doc.comments_count || 0);
    const viewsCount = Math.max(0, doc.views_count || 0);

    return {
      id: rawId,
      author: {
        id: authorRawId || '', username: authorUsername, name: doc.author?.name || doc.author?.username || 'Anonymous',
        role: doc.author?.role || 'member', icon_url: storedIcon || (hasExplicitNullIcon ? null : dynamicIcon), banner_url: storedBanner || null,
        badges: Array.isArray(doc.author?.badges) ? doc.author.badges : [],
      },
      type: doc.type || 'default', content: doc.content || null,
      created_at: doc.created_at ? new Date(doc.created_at).toISOString() : new Date().toISOString(),
      parent_publication_id: parentId, root_publication_id: rootId,
      thread_ids: (doc.thread_ids || []).map((t: any) => t.toString()),
      ...(Array.isArray(doc.reply_mentions)
        ? {
            reply_mentions: doc.reply_mentions
              .map((m: any) => ({
                id: String(m?.id || m?.user_id || m?._id || ''),
                username: String(m?.username || ''),
              }))
              .filter((m: { id: string; username: string }) => Boolean(m.id && m.username)),
          }
        : {}),
      images: PublicationMediaSanitizer.sanitizeImages(doc.images),
      embeds: PublicationMediaSanitizer.sanitizeEmbeds(doc.embeds),
      poll: PollMapper.toDomain(doc.poll),
      upvotes_count: upvotesCount, shares_count: sharesCount, quotes_count: quotesCount, comments_count: commentsCount,
      views_count: viewsCount,
      topics: mapTopics(doc.topics),
      metrics: {
        likes_count: upvotesCount, replies_count: commentsCount, reposts_count: sharesCount,
        quotes_count: quotesCount, views_count: viewsCount,
      },
      target_publication: doc.target_publication ? PublicationMapper.toDomain(doc.target_publication) : null,
    };
  }

  public static sanitizeEmbeds = (rawEmbeds?: any[]): any[] => PublicationMediaSanitizer.sanitizeEmbeds(rawEmbeds);
  public static sanitizeImages = (images?: any[]): MediaItem[] => PublicationMediaSanitizer.sanitizeImages(images);

  public static toPersistence(publication: Publication, depth: number = 0): Record<string, any> {
    const clean = PublicationMapper.stripViewerFlags(publication);
    const pubMongoId = MongoIdHelper.toMongoId(publication.id);
    const parentMongoId = publication.parent_publication_id ? MongoIdHelper.toMongoId(publication.parent_publication_id) : null;
    const rootMongoId = publication.root_publication_id ? MongoIdHelper.toMongoId(publication.root_publication_id) : null;
    const authorMongoId = publication.author?.id ? MongoIdHelper.toMongoId(publication.author.id) : null;
    return {
      ...clean,
      _id: pubMongoId,
      id: String(publication.id),
      parent_publication_id: parentMongoId,
      target_publication_id: parentMongoId,
      root_publication_id: rootMongoId,
      thread_ids: publication.thread_ids?.map((t) => MongoIdHelper.toMongoId(t)) || [],
      ...(Array.isArray(publication.reply_mentions)
        ? {
            reply_mentions: publication.reply_mentions.map((m) => ({
              user_id: MongoIdHelper.toMongoId(m.id),
              id: String(m.id),
              username: m.username,
            })),
          }
        : {}),
      author: { ...publication.author, _id: authorMongoId, id: String(publication.author?.id || '') },
      poll: PollMapper.toPersistence(publication.poll),
      topics: (publication.topics || []).map((t) => ({
        topic_id: t.topic_id ? MongoIdHelper.toMongoId(t.topic_id) : '',
        slug: t.slug,
        confidence: t.confidence,
      })),
      target_publication:
        clean.target_publication && depth < 1
          ? PublicationMapper.toPersistence(clean.target_publication, depth + 1)
          : null,
      views_count: Math.max(0, publication.views_count || 0),
      created_at: publication.created_at ? new Date(publication.created_at) : new Date(),
      upvote_count: Math.max(0, publication.upvotes_count || 0),
      share_count: Math.max(0, publication.shares_count || 0),
      comment_count: Math.max(0, publication.comments_count || 0),
      quote_count: Math.max(0, publication.quotes_count || 0),
    };
  }
}
