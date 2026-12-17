import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { Server } from '../src/Server.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { MongoIdHelper } from '../src/infrastructure/repositories/mongo/MongoIdHelper.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoFollowRepository } from '../src/infrastructure/repositories/mongo/MongoFollowRepository.js';
import { MongoBlockRepository } from '../src/infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoAffinityRepository } from '../src/infrastructure/repositories/mongo/MongoAffinityRepository.js';
import { SuggestedMemberScorer, SuggestionCandidateFeatures } from '../src/services/users/SuggestedMemberScorer.js';

function makeFeatures(overrides: Partial<SuggestionCandidateFeatures> & { id: string }): SuggestionCandidateFeatures {
  return {
    followedByFollowingCount: 0,
    followedByFollowersCount: 0,
    sharedFollowingCount: 0,
    mutualConnectionsCount: 0,
    followsViewer: false,
    decayedAffinityScore: 0,
    decayedInteractionEvents: 0,
    sharedTopicsCount: 0,
    followerCount: 0,
    publicationCount: 0,
    recentPostsCount: 0,
    recentEngagement: 0,
    hasAvatar: false,
    hasBio: false,
    ...overrides,
  };
}

describe('SuggestedMemberScorer & GET /aux/suggested-members', () => {
  const server = new Server(5022);
  const viewer = { id: '019e7200-0000-7000-8000-000000000001', username: 'sug_viewer_test', email: 'sv@test.com', role: 'member' as const };
  const connector = { id: '019e7200-0000-7000-8000-000000000002', username: 'sug_conn_test', email: 'sc@test.com', role: 'member' as const };
  const followerConn = { id: '019e7200-0000-7000-8000-000000000003', username: 'sug_fconn_test', email: 'sfc@test.com', role: 'member' as const };
  const bestCandidate = { id: '019e7200-0000-7000-8000-000000000004', username: 'sug_best_test', email: 'sb@test.com', role: 'member' as const };
  const secondCandidate = { id: '019e7200-0000-7000-8000-000000000005', username: 'sug_second_test', email: 'ss@test.com', role: 'member' as const };
  const blockedCandidate = { id: '019e7200-0000-7000-8000-000000000006', username: 'sug_blocked_test', email: 'sblk@test.com', role: 'member' as const };
  const suspendedCandidate = { id: '019e7200-0000-7000-8000-000000000007', username: 'sug_susp_test', email: 'ssusp@test.com', role: 'member' as const };

  const allUsers = [viewer, connector, followerConn, bestCandidate, secondCandidate, blockedCandidate, suspendedCandidate];
  const viewerToken = TokenService.generateAccessToken(viewer);
  const testNotifId = '019e7200-0000-7000-8000-000000000901';
  const testPubId = '019e7200-0000-7000-8000-000000000902';

  beforeAll(async () => {
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (payload) => payload);
    await MongoDatabase.connect();

    for (const u of allUsers) {
      await MongoMemberRepository.createOrUpdate({
        id: u.id,
        username: u.username,
        name: `Test ${u.username}`,
        role: u.role,
        status: u.id === suspendedCandidate.id ? 'suspended' : 'active',
        bio: u.id === bestCandidate.id ? 'Active creator' : null,
      });
    }

    // Give blocked & suspended huge follower_count to prove strict exclusion
    const membersCol = MongoDatabase.getDb().collection('members');
    await membersCol.updateOne(MongoIdHelper.idFilter(blockedCandidate.id), { $set: { follower_count: 999999, publication_count: 500 } });
    await membersCol.updateOne(MongoIdHelper.idFilter(suspendedCandidate.id), { $set: { follower_count: 999999, publication_count: 500 } });
    await membersCol.updateOne(MongoIdHelper.idFilter(secondCandidate.id), { $set: { follower_count: 50000, publication_count: 100 } });

    const nowIso = new Date().toISOString();
    // viewer -> connector (already followed, must be excluded)
    await MongoFollowRepository.follow({
      id: '019e7200-0000-7000-8000-000000000801',
      follower_id: viewer.id,
      followed_id: connector.id,
      created_at: nowIso,
    });
    // followerConn -> viewer
    await MongoFollowRepository.follow({
      id: '019e7200-0000-7000-8000-000000000802',
      follower_id: followerConn.id,
      followed_id: viewer.id,
      created_at: nowIso,
    });
    // connector -> bestCandidate & followerConn -> bestCandidate (2 mutuals)
    await MongoFollowRepository.follow({
      id: '019e7200-0000-7000-8000-000000000803',
      follower_id: connector.id,
      followed_id: bestCandidate.id,
      created_at: nowIso,
    });
    await MongoFollowRepository.follow({
      id: '019e7200-0000-7000-8000-000000000804',
      follower_id: followerConn.id,
      followed_id: bestCandidate.id,
      created_at: nowIso,
    });
    // bestCandidate -> viewer (follows_you)
    await MongoFollowRepository.follow({
      id: '019e7200-0000-7000-8000-000000000805',
      follower_id: bestCandidate.id,
      followed_id: viewer.id,
      created_at: nowIso,
    });
    // viewer blocks blockedCandidate
    await MongoBlockRepository.block(viewer.id, blockedCandidate.id);

    // Recent interaction signals with bestCandidate
    await MongoAffinityRepository.incrementAuthorAffinity(viewer.id, bestCandidate.id, 12);
    await MongoDatabase.getDb().collection('notifications').insertOne({
      _id: MongoIdHelper.toMongoId(testNotifId),
      id: testNotifId,
      recipient_id: MongoIdHelper.toMongoId(viewer.id),
      type: 'comment',
      status: 'pending',
      sender: { _id: MongoIdHelper.toMongoId(bestCandidate.id), id: bestCandidate.id, username: bestCandidate.username, name: bestCandidate.username, role: 'member', icon_url: null },
      created_at: new Date(),
    });
    await MongoDatabase.getDb().collection('publications').insertOne({
      _id: MongoIdHelper.toMongoId(testPubId),
      id: testPubId,
      type: 'default',
      content: 'Recent post by bestCandidate',
      created_at: new Date(),
      author: { _id: MongoIdHelper.toMongoId(bestCandidate.id), id: bestCandidate.id, username: bestCandidate.username, name: bestCandidate.username, role: 'member' },
      upvotes_count: 10,
      upvote_count: 10,
      comments_count: 2,
      comment_count: 2,
      shares_count: 1,
      share_count: 1,
      quotes_count: 0,
      quote_count: 0,
    });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    const db = MongoDatabase.getDb();
    const userVars = allUsers.flatMap((u) => MongoIdHelper.idVariants(u.id));
    await db.collection('follows').deleteMany({ $or: [{ follower_id: { $in: userVars } }, { followed_id: { $in: userVars } }] });
    await db.collection('blocks').deleteMany({ $or: [{ blocker_id: { $in: userVars } }, { blocked_id: { $in: userVars } }] });
    await db.collection('notifications').deleteMany({ $or: [{ _id: MongoIdHelper.toMongoId(testNotifId) }, { recipient_id: { $in: userVars } }] });
    await db.collection('publications').deleteMany({ $or: [{ _id: MongoIdHelper.toMongoId(testPubId) }, { 'author.id': { $in: userVars } }] });
    await db.collection('user_author_affinity').deleteMany({ $or: [{ user_id: { $in: userVars } }, { author_id: { $in: userVars } }] });
    await db.collection('user_topic_affinity').deleteMany({ user_id: { $in: userVars } });
    await db.collection('members').deleteMany({ $or: [{ id: { $in: userVars } }, { username: { $in: allUsers.map((u) => u.username) } }] });
    await MongoDatabase.close();
  });

  it('unit-ranks mutuals + recent interactions higher than disconnected popularity, and handles cold start', () => {
    const connected = makeFeatures({
      id: 'c1',
      followedByFollowingCount: 2,
      followedByFollowersCount: 1,
      mutualConnectionsCount: 3,
      followsViewer: true,
      decayedAffinityScore: 5,
      decayedInteractionEvents: 2,
      followerCount: 15,
      publicationCount: 10,
    });
    const disconnectedPopular = makeFeatures({
      id: 'c2',
      followerCount: 5000,
      publicationCount: 500,
    });
    const coldActive = makeFeatures({
      id: 'c3',
      sharedTopicsCount: 2,
      followerCount: 50,
      publicationCount: 20,
      recentPostsCount: 3,
      recentEngagement: 15,
      hasAvatar: true,
      hasBio: true,
    });

    const coldInactive = makeFeatures({
      id: 'c4',
      followerCount: 20,
      publicationCount: 5,
    });

    const ranked = SuggestedMemberScorer.rank([disconnectedPopular, coldInactive, coldActive, connected]);
    expect(ranked.map((r) => r.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(SuggestedMemberScorer.score(coldActive)).toBeGreaterThan(SuggestedMemberScorer.score(coldInactive));
  });

  it('unit-scores recent interactions higher than stale interactions', () => {
    const recent = makeFeatures({ id: 'r1', decayedAffinityScore: 10, decayedInteractionEvents: 3 });
    const stale = makeFeatures({ id: 'r2', decayedAffinityScore: 2, decayedInteractionEvents: 0 });
    expect(SuggestedMemberScorer.score(recent)).toBeGreaterThan(SuggestedMemberScorer.score(stale));
  });

  it('GET /aux/suggested-members defaults to 2, excludes self/followed/blocked/suspended, and ranks bestCandidate first', async () => {
    const res = await request(server.app)
      .get('/aux/suggested-members')
      .set('Authorization', `Bearer ${viewerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeLessThanOrEqual(2);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);

    const ids = res.body.data.map((u: any) => u.id);
    expect(ids).not.toContain(viewer.id);
    expect(ids).not.toContain(connector.id);
    expect(ids).not.toContain(blockedCandidate.id);
    expect(ids).not.toContain(suspendedCandidate.id);

    const first = res.body.data[0];
    expect(first.id).toBe(bestCandidate.id);
    expect(first.is_following).toBe(false);
    expect(first.follows_you).toBe(true);
    expect(first.mutual_connections_count).toBeGreaterThanOrEqual(2);
  });
});
