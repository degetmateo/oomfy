import { describe, expect, it } from 'vitest';
import {
  INTERACTION_SCORE_WEIGHTS,
  WEEKLY_TOP_PUBLICATION_WINDOW_DAYS,
  computeInteractionScore,
  computeInteractionScoreBreakdown,
} from '../src/index.js';

describe('engagement scoring helpers', () => {
  it('uses canonical weights (like=1, comment=3, share=4, quote=4) and 7-day window', () => {
    expect(INTERACTION_SCORE_WEIGHTS).toEqual({
      LIKE: 1,
      COMMENT: 3,
      SHARE: 4,
      QUOTE: 4,
    });
    expect(WEEKLY_TOP_PUBLICATION_WINDOW_DAYS).toBe(7);

    const breakdown = computeInteractionScoreBreakdown({
      upvotes_count: 5,
      comments_count: 2,
      shares_count: 1,
      quotes_count: 3,
    });

    // 5*1 + 2*3 + 1*4 + 3*4 = 5 + 6 + 4 + 12 = 27
    expect(breakdown).toEqual({
      likes: 5,
      comments: 2,
      shares: 1,
      quotes: 3,
      total_interactions: 11,
      score: 27,
    });
    expect(
      computeInteractionScore({
        upvotes_count: 5,
        comments_count: 2,
        shares_count: 1,
        quotes_count: 3,
      })
    ).toBe(27);
  });

  it('resolves max between plural and legacy singular fields and clamps negatives to zero', () => {
    const breakdown = computeInteractionScoreBreakdown({
      upvotes_count: 2,
      upvote_count: 6,
      comments_count: -4,
      comment_count: 1,
      shares_count: 3,
      share_count: 1,
      quotes_count: -2,
      quote_count: -1,
    });

    expect(breakdown).toEqual({
      likes: 6,
      comments: 1,
      shares: 3,
      quotes: 0,
      total_interactions: 10,
      score: 6 * 1 + 1 * 3 + 3 * 4 + 0 * 4,
    });
  });

  it('handles nullish input gracefully', () => {
    expect(computeInteractionScoreBreakdown(null)).toEqual({
      likes: 0,
      comments: 0,
      shares: 0,
      quotes: 0,
      total_interactions: 0,
      score: 0,
    });
    expect(computeInteractionScore(undefined)).toBe(0);
  });
});
