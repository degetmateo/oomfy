import { INTERACTION_SCORE_WEIGHTS } from '@oomfy/shared';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';
import { MongoIdHelper } from './MongoIdHelper.js';

export interface WeeklyHighlightCandidate {
  id: string;
  authorId: string;
  interactionScore: number;
  totalInteractions: number;
}

export interface FindTopCandidatesParams {
  windowStart: Date;
  windowEnd: Date;
  excludedAuthorIds?: string[];
  limit?: number;
}

export class MongoWeeklyHighlightRepository {
  public static async findTopCandidates(params: FindTopCandidatesParams): Promise<WeeklyHighlightCandidate[]> {
    const match: Record<string, unknown> = {
      type: { $in: ['default', 'quote'] },
      created_at: { $gte: params.windowStart, $lte: params.windowEnd },
    };

    if (params.excludedAuthorIds && params.excludedAuthorIds.length > 0) {
      const excludedVariants = params.excludedAuthorIds.flatMap((id) => MongoIdHelper.idVariants(id));
      if (excludedVariants.length > 0) {
        match['author.id'] = { $nin: excludedVariants };
        match['author._id'] = { $nin: excludedVariants };
      }
    }

    const limit = Math.max(1, params.limit ?? 1);
    const docs = await MongoDatabase.getDb()
      .collection('publications')
      .aggregate([
        { $match: match },
        {
          $addFields: {
            _likes: { $max: [0, { $ifNull: ['$upvotes_count', 0] }, { $ifNull: ['$upvote_count', 0] }] },
            _comments: { $max: [0, { $ifNull: ['$comments_count', 0] }, { $ifNull: ['$comment_count', 0] }] },
            _shares: { $max: [0, { $ifNull: ['$shares_count', 0] }, { $ifNull: ['$share_count', 0] }] },
            _quotes: { $max: [0, { $ifNull: ['$quotes_count', 0] }, { $ifNull: ['$quote_count', 0] }] },
          },
        },
        {
          $addFields: {
            _interaction_score: {
              $add: [
                { $multiply: ['$_likes', INTERACTION_SCORE_WEIGHTS.LIKE] },
                { $multiply: ['$_comments', INTERACTION_SCORE_WEIGHTS.COMMENT] },
                { $multiply: ['$_shares', INTERACTION_SCORE_WEIGHTS.SHARE] },
                { $multiply: ['$_quotes', INTERACTION_SCORE_WEIGHTS.QUOTE] },
              ],
            },
            _total_interactions: { $add: ['$_likes', '$_comments', '$_shares', '$_quotes'] },
          },
        },
        { $match: { _interaction_score: { $gt: 0 } } },
        { $sort: { _interaction_score: -1, _total_interactions: -1, created_at: -1, _id: -1 } },
        { $limit: limit },
        {
          $project: {
            _id: 1,
            id: 1,
            'author._id': 1,
            'author.id': 1,
            _interaction_score: 1,
            _total_interactions: 1,
          },
        },
      ])
      .toArray();

    return docs.map((d) => ({
      id: d._id ? d._id.toString() : String(d.id),
      authorId: d.author?._id?.toString() || d.author?.id?.toString() || '',
      interactionScore: Number(d._interaction_score || 0),
      totalInteractions: Number(d._total_interactions || 0),
    }));
  }
}
