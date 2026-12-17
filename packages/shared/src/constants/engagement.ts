export const INTERACTION_SCORE_WEIGHTS = {
  LIKE: 1,
  COMMENT: 3,
  SHARE: 4,
  QUOTE: 4,
} as const;

export const WEEKLY_TOP_PUBLICATION_WINDOW_DAYS = 7;

export interface InteractionCountsInput {
  upvotes_count?: number | null;
  upvote_count?: number | null;
  comments_count?: number | null;
  comment_count?: number | null;
  shares_count?: number | null;
  share_count?: number | null;
  quotes_count?: number | null;
  quote_count?: number | null;
}

export interface InteractionScoreBreakdown {
  likes: number;
  comments: number;
  shares: number;
  quotes: number;
  total_interactions: number;
  score: number;
}

export function computeInteractionScoreBreakdown(
  input: InteractionCountsInput | null | undefined
): InteractionScoreBreakdown {
  const likes = Math.max(0, Number(input?.upvotes_count) || 0, Number(input?.upvote_count) || 0);
  const comments = Math.max(0, Number(input?.comments_count) || 0, Number(input?.comment_count) || 0);
  const shares = Math.max(0, Number(input?.shares_count) || 0, Number(input?.share_count) || 0);
  const quotes = Math.max(0, Number(input?.quotes_count) || 0, Number(input?.quote_count) || 0);

  const score =
    likes * INTERACTION_SCORE_WEIGHTS.LIKE +
    comments * INTERACTION_SCORE_WEIGHTS.COMMENT +
    shares * INTERACTION_SCORE_WEIGHTS.SHARE +
    quotes * INTERACTION_SCORE_WEIGHTS.QUOTE;

  return {
    likes,
    comments,
    shares,
    quotes,
    total_interactions: likes + comments + shares + quotes,
    score,
  };
}

export function computeInteractionScore(input: InteractionCountsInput | null | undefined): number {
  return computeInteractionScoreBreakdown(input).score;
}
