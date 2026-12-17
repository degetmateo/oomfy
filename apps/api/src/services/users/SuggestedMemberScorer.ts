export const SUGGESTION_SCORE_WEIGHTS = {
  FOLLOWED_BY_FOLLOWING: 8.0,
  FOLLOWED_BY_FOLLOWERS: 6.0,
  SHARED_FOLLOWING: 4.0,
  FOLLOWS_VIEWER: 10.0,
  RECENT_INTERACTION: 8.5,
  SHARED_TOPICS: 2.5,
  RELEVANCE_FOLLOWERS: 2.0,
  RELEVANCE_POSTS: 1.2,
  RECENT_POSTS: 2.5,
  RECENT_ENGAGEMENT: 1.5,
  AVATAR_BONUS: 0.75,
  BIO_BONUS: 0.75,
} as const;

export interface SuggestionCandidateFeatures {
  id: string;
  followedByFollowingCount: number;
  followedByFollowersCount: number;
  sharedFollowingCount: number;
  mutualConnectionsCount: number;
  followsViewer: boolean;
  decayedAffinityScore: number;
  decayedInteractionEvents: number;
  sharedTopicsCount: number;
  followerCount: number;
  publicationCount: number;
  recentPostsCount: number;
  recentEngagement: number;
  hasAvatar: boolean;
  hasBio: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function computeRecencyMultiplier(
  dateInput: Date | string | null | undefined,
  nowMs: number = Date.now()
): number {
  if (!dateInput) return 0.2;
  const ms = dateInput instanceof Date ? dateInput.getTime() : new Date(dateInput).getTime();
  if (Number.isNaN(ms)) return 0.2;
  const ageDays = Math.max(0, (nowMs - ms) / DAY_MS);
  if (ageDays <= 7) return 1.0;
  if (ageDays <= 14) return 0.7;
  if (ageDays <= 30) return 0.45;
  return 0.2;
}

export class SuggestedMemberScorer {
  public static score(f: SuggestionCandidateFeatures): number {
    const raw =
      Math.log1p(Math.max(0, f.followedByFollowingCount)) * SUGGESTION_SCORE_WEIGHTS.FOLLOWED_BY_FOLLOWING +
      Math.log1p(Math.max(0, f.followedByFollowersCount)) * SUGGESTION_SCORE_WEIGHTS.FOLLOWED_BY_FOLLOWERS +
      Math.log1p(Math.max(0, f.sharedFollowingCount)) * SUGGESTION_SCORE_WEIGHTS.SHARED_FOLLOWING +
      (f.followsViewer ? SUGGESTION_SCORE_WEIGHTS.FOLLOWS_VIEWER : 0) +
      Math.log1p(Math.max(0, f.decayedAffinityScore) + Math.max(0, f.decayedInteractionEvents)) *
        SUGGESTION_SCORE_WEIGHTS.RECENT_INTERACTION +
      Math.log1p(Math.max(0, f.sharedTopicsCount)) * SUGGESTION_SCORE_WEIGHTS.SHARED_TOPICS +
      Math.log1p(Math.max(0, f.followerCount)) * SUGGESTION_SCORE_WEIGHTS.RELEVANCE_FOLLOWERS +
      Math.log1p(Math.max(0, f.publicationCount)) * SUGGESTION_SCORE_WEIGHTS.RELEVANCE_POSTS +
      Math.log1p(Math.max(0, f.recentPostsCount)) * SUGGESTION_SCORE_WEIGHTS.RECENT_POSTS +
      Math.log1p(Math.max(0, f.recentEngagement)) * SUGGESTION_SCORE_WEIGHTS.RECENT_ENGAGEMENT +
      (f.hasAvatar ? SUGGESTION_SCORE_WEIGHTS.AVATAR_BONUS : 0) +
      (f.hasBio ? SUGGESTION_SCORE_WEIGHTS.BIO_BONUS : 0);

    return Number(raw.toFixed(6));
  }

  public static rank<T extends SuggestionCandidateFeatures>(items: T[]): Array<T & { score: number }> {
    return items
      .map((item) => ({ ...item, score: this.score(item) }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.mutualConnectionsCount - a.mutualConnectionsCount ||
          b.followerCount - a.followerCount ||
          b.publicationCount - a.publicationCount ||
          a.id.localeCompare(b.id)
      );
  }
}
