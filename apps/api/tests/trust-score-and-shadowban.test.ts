import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { SECURITY_ERROR_CODES } from '@oomfy/shared';
import { PostgresTrustRepository, UserTrustProfile } from '../src/infrastructure/repositories/postgres/PostgresTrustRepository.js';
import { TrustScoreService } from '../src/services/security/TrustScoreService.js';
import { ShadowbanVisibilityService } from '../src/services/security/ShadowbanVisibilityService.js';
import { BehaviorDetectionService } from '../src/services/security/BehaviorDetectionService.js';
import { RedisRateLimitStore } from '../src/infrastructure/cache/RedisRateLimitStore.js';
import { TurnstileGuard } from '../src/middlewares/TurnstileGuard.js';
import { TurnstileService } from '../src/services/security/TurnstileService.js';
import { NotificationDispatcher } from '../src/services/notifications/NotificationDispatcher.js';
import { MongoNotificationRepository } from '../src/infrastructure/repositories/mongo/MongoNotificationRepository.js';
import { MongoPublicationRepository } from '../src/infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { MongoPublicationFeedHelper } from '../src/infrastructure/repositories/mongo/MongoPublicationFeedHelper.js';
import { QueryPublicationService } from '../src/services/publications/QueryPublicationService.js';
import { SocketGateway } from '../src/socket/SocketGateway.js';

function createMockRes() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    setHeader: vi.fn(),
  } as unknown as Response & { status: ReturnType<typeof vi.fn>; json: ReturnType<typeof vi.fn> };
}

describe('TrustScoreService, Step-Up Turnstile & Shadowban Filtering', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    TrustScoreService.clearCache();
    ShadowbanVisibilityService.invalidateCache();
    BehaviorDetectionService.clearMemoryForTests();
    BehaviorDetectionService.setClientForTests(null);
    RedisRateLimitStore.clearMemoryForTests();
    RedisRateLimitStore.setClientForTests(null);
  });

  afterEach(() => {
    BehaviorDetectionService.setClientForTests(undefined);
    RedisRateLimitStore.setClientForTests(undefined);
  });

  it('tracks trust deltas, triggers step-up (<35) and shadowban (<15), and syncs shadowban status', async () => {
    let state: UserTrustProfile = {
      user_id: 'u-1',
      trust_score: 50,
      is_shadowbanned: false,
      requires_step_up: false,
      last_trust_evaluation_at: new Date().toISOString(),
    };

    vi.spyOn(PostgresTrustRepository, 'ensureAndGet').mockImplementation(async () => ({ ...state }));
    vi.spyOn(PostgresTrustRepository, 'hasEvent').mockResolvedValue(false);
    vi.spyOn(PostgresTrustRepository, 'applyScoreDelta').mockImplementation(async (p) => {
      const nextScore = Math.max(0, Math.min(100, state.trust_score + p.delta));
      state = {
        ...state,
        trust_score: nextScore,
        requires_step_up: p.clearStepUp ? false : (state.requires_step_up || nextScore < 35),
        is_shadowbanned: state.is_shadowbanned || nextScore < 15,
      };
      return { ...state };
    });
    const syncSpy = vi.spyOn(ShadowbanVisibilityService, 'syncShadowbanStatus').mockResolvedValue(undefined);

    const verified = await TrustScoreService.recordEmailVerified('u-1');
    expect(verified.trust_score).toBe(65);

    const afterDup = await TrustScoreService.recordRepetitiveContent('u-1', 'abc123');
    expect(afterDup.trust_score).toBe(40);
    expect(afterDup.requires_step_up).toBe(false);

    const afterVel = await TrustScoreService.recordVelocityViolation('u-1', 'like', 16);
    expect(afterVel.trust_score).toBe(20);
    expect(afterVel.requires_step_up).toBe(true);
    expect(afterVel.is_shadowbanned).toBe(false);

    const afterRl = await TrustScoreService.recordRateLimitViolation('u-1', 'pub-post');
    expect(afterRl.trust_score).toBe(10);
    expect(afterRl.is_shadowbanned).toBe(true);
    expect(syncSpy).toHaveBeenCalledWith('u-1', true);
  });

  it('detects repetitive content within 5 minutes and triggers TrustScore penalty', async () => {
    const dupSpy = vi.spyOn(TrustScoreService, 'recordRepetitiveContent').mockResolvedValue({
      user_id: 'u-dup', trust_score: 25, is_shadowbanned: false, requires_step_up: true, last_trust_evaluation_at: new Date().toISOString(),
    });

    expect(await BehaviorDetectionService.checkRepetitiveContent('u-dup', 'Hola   Mundo Spam')).toBe(false);
    expect(await BehaviorDetectionService.checkRepetitiveContent('u-dup', 'hola mundo spam')).toBe(true);
    expect(dupSpy).toHaveBeenCalledTimes(1);
  });

  it('blocks flagged users with 403 REQUIRE_TURNSTILE and clears flag (+10) after valid verification', async () => {
    vi.spyOn(TrustScoreService, 'getTrustProfile').mockResolvedValue({
      user_id: 'u-flag', trust_score: 30, is_shadowbanned: false, requires_step_up: true, last_trust_evaluation_at: new Date().toISOString(),
    });
    const resolveSpy = vi.spyOn(TrustScoreService, 'resolveStepUpChallenge').mockResolvedValue({
      user_id: 'u-flag', trust_score: 40, is_shadowbanned: false, requires_step_up: false, last_trust_evaluation_at: new Date().toISOString(),
    });
    vi.spyOn(TurnstileService, 'verifyToken').mockResolvedValue({ success: true, errorCodes: [] });

    const guard = TurnstileGuard.requireStepUpIfFlagged(true);
    const res1 = createMockRes();
    guard({ user: { id: 'u-flag', role: 'member' }, headers: {}, body: {}, ip: '198.51.100.2' } as unknown as Request, res1, vi.fn() as unknown as NextFunction);
    await vi.waitFor(() => expect(res1.status).toHaveBeenCalledWith(403));
    expect(res1.json).toHaveBeenCalledWith(expect.objectContaining({ code: SECURITY_ERROR_CODES.REQUIRE_TURNSTILE }));

    const next2 = vi.fn() as unknown as NextFunction;
    guard({ user: { id: 'u-flag', role: 'member' }, headers: { 'x-turnstile-token': 'ok-tok' }, body: {}, ip: '198.51.100.2' } as unknown as Request, createMockRes(), next2);
    await vi.waitFor(() => expect(next2).toHaveBeenCalledTimes(1));
    expect(resolveSpy).toHaveBeenCalledWith('u-flag');
  });

  it('hides shadowbanned author posts from other users in feed, detail, and notifications while keeping visible to author', async () => {
    const shadowId = '01900000-0000-7000-8000-0000000000aa';
    const otherId = '01900000-0000-7000-8000-0000000000bb';
    vi.spyOn(ShadowbanVisibilityService, 'getShadowbannedUserIds').mockResolvedValue(new Set([shadowId]));

    // 1. Feed query excludes shadowId for otherId, keeps for shadowId itself
    const findMock = vi.fn().mockReturnValue({
      sort: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      toArray: vi.fn().mockResolvedValue([]),
    });
    const fakeCol = { find: findMock, findOne: vi.fn() } as any;

    await MongoPublicationFeedHelper.findFeed(fakeCol, { feed: 'global', userId: otherId, skipThreadPreviews: true });
    const otherQuery = findMock.mock.calls[0]?.[0];
    expect(JSON.stringify(otherQuery)).toContain('$nin');

    findMock.mockClear();
    await MongoPublicationFeedHelper.findFeed(fakeCol, { feed: 'global', userId: shadowId, skipThreadPreviews: true });
    const selfQuery = findMock.mock.calls[0]?.[0];
    expect(JSON.stringify(selfQuery || {})).not.toContain('$nin');

    // 2. Detail returns 404 to others, visible to author
    vi.spyOn(MongoPublicationRepository, 'findById').mockResolvedValue({
      id: 'pub-1', author: { id: shadowId, username: 'shad', name: 'Shad', role: 'member' }, type: 'default', content: 'hi',
    } as any);
    vi.spyOn(MongoPublicationRepository, 'findAncestors').mockResolvedValue([]);
    vi.spyOn(MongoPublicationRepository, 'findReplies').mockResolvedValue([]);

    await expect(QueryPublicationService.getById('pub-1', otherId)).rejects.toMatchObject({ statusCode: 404 });
    const ownView = await QueryPublicationService.getById('pub-1', shadowId);
    expect(ownView.publication.id).toBe('pub-1');

    // 3. Notifications suppressed for shadowbanned sender
    const createNotifSpy = vi.spyOn(MongoNotificationRepository, 'create').mockResolvedValue(undefined);
    const socketSpy = vi.spyOn(SocketGateway, 'sendNotification').mockImplementation(() => {});
    await NotificationDispatcher.dispatch({
      recipientId: otherId,
      sender: { id: shadowId, username: 'shad', name: 'Shad', role: 'member' },
      type: 'upvote',
      targetPublicationId: 'pub-2',
      push: { title: 't', body: 'b', url: '/u', category: 'upvotes' },
    });
    expect(createNotifSpy).not.toHaveBeenCalled();
    expect(socketSpy).not.toHaveBeenCalled();
  });
});
