import { CandidateDoc } from './ForYouCandidateRecall.js';

export interface HardFilterParams {
  userId?: string;
  blockedAuthorIds: Set<string>;
  seenIds: Set<string>;
}

export class ForYouHardFilter {
  public static filter(
    candidates: CandidateDoc[],
    params: HardFilterParams
  ): { kept: CandidateDoc[]; removedCount: number } {
    const kept: CandidateDoc[] = [];
    let removedCount = 0;

    for (const item of candidates) {
      const doc = item.doc;
      const type = doc?.type || 'default';
      if (type !== 'default' && type !== 'quote') {
        removedCount += 1;
        continue;
      }

      const authorId = doc?.author?._id?.toString() || doc?.author?.id?.toString() || '';
      if (params.userId && authorId === params.userId) {
        removedCount += 1;
        continue;
      }
      if (authorId && params.blockedAuthorIds.has(authorId)) {
        removedCount += 1;
        continue;
      }
      if (params.seenIds.has(item.id)) {
        removedCount += 1;
        continue;
      }
      kept.push(item);
    }

    return { kept, removedCount };
  }
}
