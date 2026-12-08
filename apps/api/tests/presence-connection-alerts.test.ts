import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { Server } from '../src/Server.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoFollowRepository } from '../src/infrastructure/repositories/mongo/MongoFollowRepository.js';
import { MongoBlockRepository } from '../src/infrastructure/repositories/mongo/MongoBlockRepository.js';
import { PresenceService } from '../src/services/presence/PresenceService.js';
import { SocketGateway } from '../src/socket/SocketGateway.js';

describe('PresenceService, /settings/presence & /follows/online', () => {
  const server = new Server(5023);
  const alice = { id: uuidv7(), username: 'pres_alice', name: 'Alice', email: 'pa@test.com', role: 'member' as const };
  const bob = { id: uuidv7(), username: 'pres_bob', name: 'Bob', email: 'pb@test.com', role: 'member' as const };
  const carol = { id: uuidv7(), username: 'pres_carol', name: 'Carol', email: 'pc@test.com', role: 'member' as const };
  const aliceToken = TokenService.generateAccessToken(alice);
  const bobToken = TokenService.generateAccessToken(bob);

  beforeEach(() => {
    vi.restoreAllMocks();
    PresenceService.resetForTests();
    PresenceService.OFFLINE_GRACE_MS = 0;
    PresenceService.AWAY_NOTIFY_THRESHOLD_MS = 10 * 60 * 1000;
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (p) => p);
  });

  afterEach(() => {
    PresenceService.resetForTests();
    PresenceService.OFFLINE_GRACE_MS = 5_000;
    vi.useRealTimers();
  });

  it('notifies connected non-blocked followers on connect, deduplicates multi-tab/grace, and lists online followed users', async () => {
    vi.spyOn(MongoMemberRepository, 'findById').mockImplementation(async (id) => {
      if (id === alice.id) return { id: alice.id, username: alice.username, name: alice.name, notify_followers_on_connect: true } as any;
      if (id === bob.id) return { id: bob.id, username: bob.username, name: bob.name, notify_followers_on_connect: true } as any;
      return { id: carol.id, username: carol.username, name: carol.name, notify_followers_on_connect: true } as any;
    });
    // Bob follows Alice; Carol is blocked
    vi.spyOn(MongoFollowRepository, 'filterFollowers').mockResolvedValue(new Set([bob.id, carol.id]));
    vi.spyOn(MongoBlockRepository, 'getBlockedRelationIds').mockResolvedValue(new Set([carol.id]));
    vi.spyOn(MongoFollowRepository, 'filterFollowing').mockImplementation(async (viewerId) =>
      viewerId === bob.id ? new Set([alice.id]) : new Set()
    );

    const sendSpy = vi.spyOn(SocketGateway, 'sendToUser').mockImplementation(() => {});

    // Bob connects first
    await PresenceService.handleSocketConnected('sock-bob', bob);
    // Alice connects -> Bob gets online alert + update; Carol (blocked) gets nothing
    await PresenceService.handleSocketConnected('sock-alice-1', alice);

    expect(sendSpy).toHaveBeenCalledWith(
      bob.id,
      'presence:following-update',
      expect.objectContaining({ type: 'online', userId: alice.id })
    );
    expect(sendSpy).toHaveBeenCalledWith(
      bob.id,
      'presence:user-online',
      expect.objectContaining({ reason: 'connect', user: expect.objectContaining({ id: alice.id, username: alice.username }) })
    );
    expect(sendSpy).not.toHaveBeenCalledWith(carol.id, expect.anything(), expect.anything());

    // Multi-tab connect by Alice does not re-notify Bob
    sendSpy.mockClear();
    await PresenceService.handleSocketConnected('sock-alice-2', alice);
    expect(sendSpy).not.toHaveBeenCalled();

    // GET /follows/online for Bob includes Alice
    const res = await request(server.app)
      .get('/follows/online?limit=25')
      .set('Authorization', `Bearer ${bobToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].username).toBe(alice.username);
  });

  it('notifies followers when returning after >= 10 minutes away', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T12:00:00Z'));

    vi.spyOn(MongoMemberRepository, 'findById').mockResolvedValue({
      id: alice.id, username: alice.username, name: alice.name, notify_followers_on_connect: true,
    } as any);
    vi.spyOn(MongoFollowRepository, 'filterFollowers').mockResolvedValue(new Set([bob.id]));
    vi.spyOn(MongoBlockRepository, 'getBlockedRelationIds').mockResolvedValue(new Set());
    const sendSpy = vi.spyOn(SocketGateway, 'sendToUser').mockImplementation(() => {});

    await PresenceService.handleSocketConnected('sock-bob', bob);
    await PresenceService.handleSocketConnected('sock-alice', alice);
    sendSpy.mockClear();

    // Short return (2 min) -> ignored
    vi.advanceTimersByTime(2 * 60 * 1000);
    await PresenceService.handleUserReturnAfterAway(alice, 2 * 60 * 1000);
    expect(sendSpy).not.toHaveBeenCalled();

    // Long return (>= 10 min total elapsed) -> notifies followers
    vi.advanceTimersByTime(9 * 60 * 1000);
    await PresenceService.handleUserReturnAfterAway(alice, 11 * 60 * 1000);
    expect(sendSpy).toHaveBeenCalledWith(
      bob.id,
      'presence:user-online',
      expect.objectContaining({ reason: 'return', user: expect.objectContaining({ id: alice.id }) })
    );
  });

  it('allows disabling notify_followers_on_connect via PUT /settings/presence and immediately hides user', async () => {
    vi.spyOn(MongoMemberRepository, 'findById').mockResolvedValue({
      id: alice.id, username: alice.username, name: alice.name, notify_followers_on_connect: true,
    } as any);
    const setSpy = vi.spyOn(MongoMemberRepository, 'setNotifyFollowersOnConnect').mockResolvedValue(undefined);
    vi.spyOn(MongoFollowRepository, 'filterFollowers').mockResolvedValue(new Set([bob.id]));
    vi.spyOn(MongoBlockRepository, 'getBlockedRelationIds').mockResolvedValue(new Set());
    const sendSpy = vi.spyOn(SocketGateway, 'sendToUser').mockImplementation(() => {});

    await PresenceService.handleSocketConnected('sock-bob', bob);
    await PresenceService.handleSocketConnected('sock-alice', alice);
    sendSpy.mockClear();

    const res = await request(server.app)
      .put('/settings/presence')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ notify_followers_on_connect: false });

    expect(res.status).toBe(200);
    expect(res.body.data.notify_followers_on_connect).toBe(false);
    expect(setSpy).toHaveBeenCalledWith(alice.id, false);
    expect(sendSpy).toHaveBeenCalledWith(
      bob.id,
      'presence:following-update',
      { type: 'offline', userId: alice.id }
    );
  });
});
