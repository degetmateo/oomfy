import { TRUST_CONFIG } from '@oomfy/shared';
import { PostgresTrustRepository, UserTrustProfile } from '../../infrastructure/repositories/postgres/PostgresTrustRepository.js';
import { AccountAgeService } from './AccountAgeService.js';
import { ShadowbanVisibilityService } from './ShadowbanVisibilityService.js';

const PROFILE_CACHE_TTL_MS = 15_000;
const DAY_MS = 24 * 3_600_000;
const WEEK_MS = 7 * DAY_MS;

const profileCache = new Map<string, { profile: UserTrustProfile; expiresAt: number }>();

export class TrustScoreService {
  public static clearCache(): void {
    profileCache.clear();
  }

  private static setCache(profile: UserTrustProfile): void {
    profileCache.set(profile.user_id, { profile, expiresAt: Date.now() + PROFILE_CACHE_TTL_MS });
  }

  public static async getTrustProfile(userId: string): Promise<UserTrustProfile> {
    const cached = profileCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.profile;
    }

    const profile = await PostgresTrustRepository.ensureAndGet(userId);
    this.setCache(profile);
    const lastEval = new Date(profile.last_trust_evaluation_at).getTime();
    if (Number.isFinite(lastEval) && Date.now() - lastEval > DAY_MS) {
      this.evaluateAccountAgeBonus(userId).catch(() => {});
    }
    return profile;
  }

  private static async applyDelta(params: {
    userId: string;
    eventType: string;
    delta: number;
    metadata?: Record<string, unknown>;
    clearStepUp?: boolean;
    oncePerEventType?: boolean;
  }): Promise<UserTrustProfile> {
    const prev = await PostgresTrustRepository.ensureAndGet(params.userId);
    const updated = await PostgresTrustRepository.applyScoreDelta(params);
    this.setCache(updated);
    if (updated.is_shadowbanned !== prev.is_shadowbanned) {
      await ShadowbanVisibilityService.syncShadowbanStatus(params.userId, updated.is_shadowbanned).catch(() => {});
    }
    return updated;
  }

  public static async recordEmailVerified(userId: string): Promise<UserTrustProfile> {
    if (await PostgresTrustRepository.hasEvent(userId, 'email_verified')) {
      return this.getTrustProfile(userId);
    }
    return this.applyDelta({
      userId,
      eventType: 'email_verified',
      delta: TRUST_CONFIG.DELTAS.EMAIL_VERIFIED,
      oncePerEventType: true,
    });
  }

  public static async recordPasskeyRegistered(userId: string): Promise<UserTrustProfile> {
    if (await PostgresTrustRepository.hasEvent(userId, 'passkey_registered')) {
      return this.getTrustProfile(userId);
    }
    return this.applyDelta({
      userId,
      eventType: 'passkey_registered',
      delta: TRUST_CONFIG.DELTAS.PASSKEY_REGISTERED,
      oncePerEventType: true,
    });
  }

  public static async evaluateAccountAgeBonus(userId: string): Promise<UserTrustProfile | null> {
    const createdAtMs = await AccountAgeService.getAccountCreatedAtMs(userId);
    if (createdAtMs === null) return null;
    const completedWeeks = Math.floor((Date.now() - createdAtMs) / WEEK_MS);
    if (completedWeeks <= 0) return null;

    const targetBonus = Math.min(TRUST_CONFIG.DELTAS.ACCOUNT_AGE_MAX, completedWeeks * TRUST_CONFIG.DELTAS.ACCOUNT_AGE_WEEKLY);
    const awarded = await PostgresTrustRepository.sumEventDelta(userId, 'account_age_bonus');
    const pending = targetBonus - awarded;
    if (pending <= 0) return null;

    if (await PostgresTrustRepository.hasRecentNegativeEvents(userId, 7)) return null;
    return this.applyDelta({
      userId,
      eventType: 'account_age_bonus',
      delta: pending,
      metadata: { completed_weeks: completedWeeks },
    });
  }

  public static recordVelocityViolation(userId: string, action: 'like' | 'follow', count: number): Promise<UserTrustProfile> {
    return this.applyDelta({
      userId,
      eventType: 'velocity_violation',
      delta: TRUST_CONFIG.DELTAS.VELOCITY_VIOLATION,
      metadata: { action, count },
    });
  }

  public static recordRepetitiveContent(userId: string, hashPrefix: string): Promise<UserTrustProfile> {
    return this.applyDelta({
      userId,
      eventType: 'repetitive_content',
      delta: TRUST_CONFIG.DELTAS.REPETITIVE_CONTENT,
      metadata: { hash_prefix: hashPrefix },
    });
  }

  public static recordRateLimitViolation(userId: string, prefix: string): Promise<UserTrustProfile> {
    return this.applyDelta({
      userId,
      eventType: 'rate_limit_repeated',
      delta: TRUST_CONFIG.DELTAS.RATE_LIMIT_REPEATED,
      metadata: { prefix },
    });
  }

  public static resolveStepUpChallenge(userId: string): Promise<UserTrustProfile> {
    return this.applyDelta({
      userId,
      eventType: 'step_up_passed',
      delta: TRUST_CONFIG.DELTAS.STEP_UP_PASSED,
      clearStepUp: true,
    });
  }
}
