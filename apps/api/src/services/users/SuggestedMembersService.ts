import { LIMITS, PublicUser } from '@oomfy/shared';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoFollowRepository } from '../../infrastructure/repositories/mongo/MongoFollowRepository.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoSuggestionSignalsRepository } from '../../infrastructure/repositories/mongo/MongoSuggestionSignalsRepository.js';
import { SuggestedMemberScorer, SuggestionCandidateFeatures } from './SuggestedMemberScorer.js';

const MAX_CANDIDATE_POOL = 80;

interface CandidateEntry {
  user: PublicUser;
  features: SuggestionCandidateFeatures;
}

export class SuggestedMembersService {
  public static async getSuggested(
    viewerId: string,
    limit: number = LIMITS.SUGGESTED_MEMBERS_ASIDE_LIMIT,
    nowMs: number = Date.now()
  ): Promise<PublicUser[]> {
    const safeLimit = Math.min(Math.max(1, Number(limit) || LIMITS.SUGGESTED_MEMBERS_ASIDE_LIMIT), 30);
    const [followedIds, blockedIds] = await Promise.all([
      MongoFollowRepository.getFollowedUserIds(viewerId),
      MongoBlockRepository.getBlockedRelationIds(viewerId),
    ]);
    const excludedSet = new Set<string>([viewerId, ...followedIds, ...blockedIds]);

    const [graph, interactions, popularMembers] = await Promise.all([
      MongoSuggestionSignalsRepository.getSocialGraphSignals(viewerId, followedIds, excludedSet),
      MongoSuggestionSignalsRepository.getRecentInteractionSignals(viewerId, excludedSet, nowMs),
      MongoMemberRepository.findSuggested(Math.max(30, safeLimit * 5), viewerId),
    ]);

    const memberMap = new Map<string, PublicUser>();
    for (const m of popularMembers) {
      if (m.id && !excludedSet.has(m.id)) memberMap.set(m.id, m);
    }

    const orderedIds: string[] = [];
    const seen = new Set<string>();
    const addId = (id: string) => {
      if (id && !excludedSet.has(id) && !seen.has(id) && orderedIds.length < MAX_CANDIDATE_POOL) {
        seen.add(id);
        orderedIds.push(id);
      }
    };
    graph.candidateIds.forEach(addId);
    interactions.candidateIds.forEach(addId);
    memberMap.forEach((_u, id) => addId(id));

    const missingIds = orderedIds.filter((id) => !memberMap.has(id));
    if (missingIds.length > 0) {
      const fetched = await MongoMemberRepository.findActiveByIds(missingIds);
      for (const u of fetched) if (u.id && !excludedSet.has(u.id)) memberMap.set(u.id, u);
    }

    const activeUsers = orderedIds.map((id) => memberMap.get(id)).filter((u): u is PublicUser => Boolean(u));
    if (activeUsers.length === 0) return [];

    const activity = await MongoSuggestionSignalsRepository.getCandidateActivityAndTopics(
      viewerId,
      activeUsers.map((u) => u.id),
      nowMs
    );

    const entries: CandidateEntry[] = activeUsers.map((user) => ({
      user,
      features: {
        id: user.id,
        followedByFollowingCount: graph.followedByFollowing.get(user.id) ?? 0,
        followedByFollowersCount: graph.followedByFollowers.get(user.id) ?? 0,
        sharedFollowingCount: graph.sharedFollowing.get(user.id) ?? 0,
        mutualConnectionsCount: graph.mutualCounts.get(user.id) ?? 0,
        followsViewer: graph.followsYouSet.has(user.id),
        decayedAffinityScore: interactions.decayedAffinity.get(user.id) ?? 0,
        decayedInteractionEvents: interactions.decayedEvents.get(user.id) ?? 0,
        sharedTopicsCount: activity.sharedTopics.get(user.id) ?? 0,
        followerCount: Math.max(0, user.follower_count || 0),
        publicationCount: Math.max(0, user.publication_count || 0),
        recentPostsCount: activity.recentPosts.get(user.id) ?? 0,
        recentEngagement: activity.recentEngagement.get(user.id) ?? 0,
        hasAvatar: Boolean(user.icon_url),
        hasBio: Boolean(user.bio && user.bio.trim().length > 0),
      },
    }));

    return SuggestedMemberScorer.rank(entries.map((e) => e.features))
      .slice(0, safeLimit)
      .map((ranked) => {
        const user = memberMap.get(ranked.id)!;
        return {
          ...user,
          is_following: false,
          follows_you: ranked.followsViewer,
          mutual_connections_count: ranked.mutualConnectionsCount,
        };
      });
  }
}
