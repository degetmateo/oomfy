import { PublicationTopic } from '@oomfy/shared';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoAffinityRepository } from '../../infrastructure/repositories/mongo/MongoAffinityRepository.js';
import { MongoIdHelper } from '../../infrastructure/repositories/mongo/MongoIdHelper.js';

export type AffinityInteractionKind = 'upvote' | 'comment' | 'quote' | 'share';

const WEIGHTS: Record<AffinityInteractionKind, { topic: number; author: number }> = {
  upvote: { topic: 1.0, author: 1.5 },
  comment: { topic: 2.5, author: 3.0 },
  quote: { topic: 2.5, author: 3.0 },
  share: { topic: 2.5, author: 3.0 },
};

const VIEW_DWELL_WEIGHT = { topic: 0.1, author: 0.1 };

export interface AffinityTargetPublication {
  author?: { id?: string | null };
  topics?: PublicationTopic[];
}

export class AffinityUpdateService {
  public static async applyPublicationInteraction(
    userId: string,
    pub: AffinityTargetPublication,
    topicDelta: number,
    authorDelta: number
  ): Promise<void> {
    const authorId = pub.author?.id ? String(pub.author.id) : '';
    if (!userId || (authorId && authorId === userId)) return;

    const ops: Array<Promise<void>> = [];
    if (authorId && authorDelta !== 0) {
      ops.push(MongoAffinityRepository.incrementAuthorAffinity(userId, authorId, authorDelta));
    }
    for (const topic of pub.topics || []) {
      if (topic?.topic_id && topic?.slug && topicDelta !== 0) {
        ops.push(
          MongoAffinityRepository.incrementTopicAffinity(userId, topic.topic_id, topic.slug, topicDelta)
        );
      }
    }
    await Promise.all(ops);
  }

  public static dispatchInteraction(
    userId: string | undefined,
    pub: AffinityTargetPublication | null | undefined,
    kind: AffinityInteractionKind
  ): void {
    if (!userId || !pub) return;
    const authorId = pub.author?.id ? String(pub.author.id) : '';
    if (authorId && authorId === userId) return;
    const w = WEIGHTS[kind];
    BackgroundTaskDispatcher.dispatch(`affinity:${kind}:${userId}`, async () => {
      await this.applyPublicationInteraction(userId, pub, w.topic, w.author);
    });
  }

  public static dispatchDwellViews(userId: string, pubIds: string[]): void {
    const unique = Array.from(new Set(pubIds.filter(Boolean)));
    if (!userId || unique.length === 0) return;
    BackgroundTaskDispatcher.dispatch(`affinity:dwell:${userId}`, async () => {
      const filters = unique.flatMap((id) => MongoIdHelper.idFilter(id).$or);
      const docs = await MongoDatabase.getDb()
        .collection('publications')
        .find({ $or: filters }, { projection: { author: 1, topics: 1 } })
        .toArray();
      await Promise.all(
        docs.map((doc: any) =>
          this.applyPublicationInteraction(
            userId,
            {
              author: { id: doc.author?._id?.toString() || doc.author?.id?.toString() || '' },
              topics: Array.isArray(doc.topics)
                ? doc.topics.map((t: any) => ({
                    topic_id: t.topic_id?.toString() || '',
                    slug: String(t.slug || ''),
                    confidence: Number(t.confidence || 0),
                  }))
                : [],
            },
            VIEW_DWELL_WEIGHT.topic,
            VIEW_DWELL_WEIGHT.author
          )
        )
      );
    });
  }
}
