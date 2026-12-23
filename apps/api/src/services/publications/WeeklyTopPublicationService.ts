import {
  WEEKLY_TOP_PUBLICATION_WINDOW_DAYS,
  WeeklyTopPublicationResult,
  computeInteractionScoreBreakdown,
} from '@oomfy/shared';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { ShadowbanVisibilityService } from '../security/ShadowbanVisibilityService.js';
import { MongoPublicationRepository } from '../../infrastructure/repositories/mongo/MongoPublicationRepository.js';
import {
  MongoWeeklyHighlightRepository,
  WeeklyHighlightCandidate,
} from '../../infrastructure/repositories/mongo/MongoWeeklyHighlightRepository.js';

const CACHE_TTL_MS = 45_000;
const TOP_POOL_LIMIT = 10;
const WINDOW_MS = WEEKLY_TOP_PUBLICATION_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export class WeeklyTopPublicationService {
  private static poolCache: { expiresAt: number; candidates: WeeklyHighlightCandidate[] } | null = null;
  private static inflight: Promise<WeeklyHighlightCandidate[]> | null = null;

  public static clearCache(): void {
    this.poolCache = null;
    this.inflight = null;
  }

  private static async getGlobalCandidates(windowStart: Date, windowEnd: Date): Promise<WeeklyHighlightCandidate[]> {
    if (this.poolCache && this.poolCache.expiresAt > Date.now()) return this.poolCache.candidates;
    if (this.inflight) return this.inflight;

    const pending = MongoWeeklyHighlightRepository.findTopCandidates({ windowStart, windowEnd, limit: TOP_POOL_LIMIT })
      .then((candidates) => {
        this.poolCache = { expiresAt: Date.now() + CACHE_TTL_MS, candidates };
        return candidates;
      })
      .finally(() => {
        if (this.inflight === pending) this.inflight = null;
      });
    this.inflight = pending;
    return pending;
  }

  private static async hydrateCandidate(
    candidateId: string,
    viewerId: string,
    windowStart: Date,
    windowEnd: Date
  ): Promise<WeeklyTopPublicationResult | null> {
    const publication = await MongoPublicationRepository.findById(candidateId, viewerId);
    if (!publication) return null;

    const { score, ...breakdown } = computeInteractionScoreBreakdown(publication);
    if (score <= 0) return null;

    return {
      publication,
      interaction_score: score,
      breakdown,
      window_days: WEEKLY_TOP_PUBLICATION_WINDOW_DAYS,
      window_start: windowStart.toISOString(),
      window_end: windowEnd.toISOString(),
    };
  }

  public static async getWeeklyTop(
    viewerId: string,
    options?: { now?: Date; bypassCache?: boolean }
  ): Promise<WeeklyTopPublicationResult | null> {
    const windowEnd = options?.now ?? new Date();
    const windowStart = new Date(windowEnd.getTime() - WINDOW_MS);
    const [rawBlockedIds, shadowExcluded] = await Promise.all([
      MongoBlockRepository.getBlockedRelationIds(viewerId),
      ShadowbanVisibilityService.getExcludedIdsForViewer(viewerId),
    ]);
    const blockedIds = new Set([...rawBlockedIds, ...shadowExcluded]);
    const useCache = !options?.now && !options?.bypassCache && process.env.NODE_ENV !== 'test';

    if (useCache) {
      const candidates = await this.getGlobalCandidates(windowStart, windowEnd);
      for (const cand of candidates) {
        if (cand.authorId && blockedIds.has(cand.authorId)) continue;
        const result = await this.hydrateCandidate(cand.id, viewerId, windowStart, windowEnd);
        if (result) return result;
      }
    }

    const fallback = await MongoWeeklyHighlightRepository.findTopCandidates({
      windowStart,
      windowEnd,
      excludedAuthorIds: Array.from(blockedIds),
      limit: 1,
    });
    return fallback.length > 0 ? this.hydrateCandidate(fallback[0].id, viewerId, windowStart, windowEnd) : null;
  }
}
