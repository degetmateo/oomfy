import { Topic, UpdateTopicInterestsInput, UserTopicAffinity } from '@oomfy/shared';
import { BadRequestError } from '../../errors/AppError.js';
import { ForYouCachePort } from '../../infrastructure/cache/ForYouCachePort.js';
import { ForYouCacheRegistry } from '../../infrastructure/cache/ForYouCacheRegistry.js';
import { MongoAffinityRepository } from '../../infrastructure/repositories/mongo/MongoAffinityRepository.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoTopicRepository } from '../../infrastructure/repositories/mongo/MongoTopicRepository.js';

export class TopicOnboardingService {
  public static async listCatalog(): Promise<Topic[]> {
    const records = await MongoTopicRepository.listActive();
    return records.map(({ id, slug, name, is_active }) => ({ id, slug, name, is_active }));
  }

  public static async getMyTopics(userId: string): Promise<{ topics: UserTopicAffinity[]; onboarded: boolean }> {
    const [topics, member] = await Promise.all([
      MongoAffinityRepository.getAllTopics(userId),
      MongoMemberRepository.findById(userId),
    ]);
    const onboarded = Boolean(member?.topics_onboarded_at) || topics.length > 0;
    return { topics, onboarded };
  }

  public static async updateInterests(
    userId: string,
    input: UpdateTopicInterestsInput,
    cache: ForYouCachePort = ForYouCacheRegistry.get()
  ): Promise<{ topics: UserTopicAffinity[]; onboarded: boolean }> {
    const nowIso = new Date().toISOString();
    if ('skip' in input && input.skip === true) {
      await MongoMemberRepository.setTopicsOnboardedAt(userId, nowIso);
      const topics = await MongoAffinityRepository.getAllTopics(userId);
      return { topics, onboarded: true };
    }

    const slugs = 'topic_slugs' in input ? input.topic_slugs : [];
    const matched = await MongoTopicRepository.findBySlugs(slugs);
    if (matched.length !== slugs.length) {
      throw new BadRequestError('Uno o más temas seleccionados no son válidos o no están activos.');
    }

    await MongoAffinityRepository.seedOnboardingTopics(
      userId,
      matched.map((t) => ({ id: t.id, slug: t.slug })),
      5.0
    );
    await MongoMemberRepository.setTopicsOnboardedAt(userId, nowIso);
    await cache.invalidateFeed(userId);

    const topics = await MongoAffinityRepository.getAllTopics(userId);
    return { topics, onboarded: true };
  }
}
