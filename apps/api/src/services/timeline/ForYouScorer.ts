import { CandidateDoc } from './ForYouCandidateRecall.js';

export const FOR_YOU_SCORING_WEIGHTS = {
  W1_TOPIC: 3.0,
  W2_AUTHOR: 2.0,
  W3_ENGAGEMENT: 1.5,
  GRAVITY: 1.5,
} as const;

export interface ScoringContext {
  anchorMs: number;
  topicScores: Map<string, number>;
  authorScores: Map<string, number>;
}

export interface ScoredCandidate {
  id: string;
  score: number;
  pool: CandidateDoc['pool'];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class ForYouScorer {
  public static computeEngagement(doc: any): number {
    const likes = Math.max(0, doc?.upvotes_count || 0, doc?.upvote_count || 0);
    const replies = Math.max(0, doc?.comments_count || 0, doc?.comment_count || 0);
    const reposts =
      Math.max(0, doc?.shares_count || 0, doc?.share_count || 0) +
      Math.max(0, doc?.quotes_count || 0, doc?.quote_count || 0);
    return likes + replies * 3 + reposts * 4;
  }

  public static computeTopicAffinity(docTopics: any[], topicScores: Map<string, number>): number {
    if (!Array.isArray(docTopics) || topicScores.size === 0) return 0;
    let total = 0;
    for (const t of docTopics) {
      const slug = typeof t?.slug === 'string' ? t.slug : '';
      const score = topicScores.get(slug);
      if (score !== undefined) {
        const conf = typeof t.confidence === 'number' ? clamp(t.confidence, 0, 1) : 1;
        total += clamp(score, -5, 20) * conf;
      }
    }
    return clamp(total, -10, 25);
  }

  public static scoreOne(doc: any, ctx: ScoringContext): number {
    const topicAff = this.computeTopicAffinity(doc?.topics, ctx.topicScores);
    const authorId = doc?.author?._id?.toString() || doc?.author?.id?.toString() || '';
    const authorAff = authorId ? clamp(ctx.authorScores.get(authorId) ?? 0, -10, 25) : 0;
    const engagement = this.computeEngagement(doc);

    const numerator =
      topicAff * FOR_YOU_SCORING_WEIGHTS.W1_TOPIC +
      authorAff * FOR_YOU_SCORING_WEIGHTS.W2_AUTHOR +
      Math.log10(engagement + 1) * FOR_YOU_SCORING_WEIGHTS.W3_ENGAGEMENT;

    const createdMs = doc?.created_at ? new Date(doc.created_at).getTime() : ctx.anchorMs;
    const hours = Math.max(0, (ctx.anchorMs - createdMs) / 3_600_000);
    const denominator = Math.pow(hours + 2, FOR_YOU_SCORING_WEIGHTS.GRAVITY);
    return Number((numerator / denominator).toFixed(8));
  }

  public static rank(candidates: CandidateDoc[], ctx: ScoringContext): ScoredCandidate[] {
    return candidates
      .map((item) => ({ id: item.id, score: this.scoreOne(item.doc, ctx), pool: item.pool }))
      .sort((a, b) => b.score - a.score || b.id.localeCompare(a.id));
  }
}
