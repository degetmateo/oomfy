import { FollowingOnlineUpdatePayload, OnlineFollowedUser, UserConnectedAlertPayload } from '@oomfy/shared';
import { MongoBlockRepository } from '../../infrastructure/repositories/mongo/MongoBlockRepository.js';
import { MongoFollowRepository } from '../../infrastructure/repositories/mongo/MongoFollowRepository.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { SocketGateway } from '../../socket/SocketGateway.js';

export class PresenceService {
  public static AWAY_NOTIFY_THRESHOLD_MS = 10 * 60 * 1000;
  public static OFFLINE_GRACE_MS = 5_000;

  private static userSockets = new Map<string, Set<string>>();
  private static visibleOnlineUsers = new Map<string, OnlineFollowedUser>();
  private static offlineGraceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private static lastOfflineAt = new Map<string, number>();
  private static lastNotifiedAt = new Map<string, number>();
  private static notifyPrefCache = new Map<string, boolean>();

  private static getOtherConnectedUserIds(excludeUserId: string): string[] {
    const ids: string[] = [];
    for (const [uid, sockets] of this.userSockets.entries()) {
      if (uid !== excludeUserId && sockets.size > 0) ids.push(uid);
    }
    return ids;
  }

  private static async buildSnapshot(user: { id: string; username: string; name?: string }): Promise<{
    snapshot: OnlineFollowedUser;
    shouldNotify: boolean;
  }> {
    const member = await MongoMemberRepository.findById(user.id).catch(() => null);
    const shouldNotify = member ? member.notify_followers_on_connect !== false : (this.notifyPrefCache.get(user.id) ?? true);
    this.notifyPrefCache.set(user.id, shouldNotify);
    return {
      shouldNotify,
      snapshot: {
        id: user.id,
        username: member?.username || user.username,
        name: member?.name || user.name || user.username,
        icon_url: member?.icon_url ?? null,
        connected_at: new Date().toISOString(),
      },
    };
  }

  private static async notifyConnectedFollowers(
    subjectUserId: string,
    snapshot: OnlineFollowedUser | null,
    updateType: 'online' | 'offline',
    alertReason: 'connect' | 'return' | null
  ): Promise<void> {
    const connectedOthers = this.getOtherConnectedUserIds(subjectUserId);
    if (connectedOthers.length === 0) return;

    const [followers, blockedIds] = await Promise.all([
      MongoFollowRepository.filterFollowers(subjectUserId, connectedOthers),
      MongoBlockRepository.getBlockedRelationIds(subjectUserId),
    ]);
    const updatePayload: FollowingOnlineUpdatePayload =
      updateType === 'online' && snapshot
        ? { type: 'online', userId: subjectUserId, user: snapshot }
        : { type: 'offline', userId: subjectUserId };
    const alertPayload: UserConnectedAlertPayload | null =
      alertReason && updateType === 'online' && snapshot
        ? { user: snapshot, reason: alertReason, timestamp: new Date().toISOString() }
        : null;

    for (const followerId of followers) {
      if (blockedIds.has(followerId)) continue;
      SocketGateway.sendToUser(followerId, 'presence:following-update', updatePayload);
      if (alertPayload) SocketGateway.sendToUser(followerId, 'presence:user-online', alertPayload);
    }
  }

  private static async finalizeOffline(userId: string): Promise<void> {
    this.offlineGraceTimers.delete(userId);
    if ((this.userSockets.get(userId)?.size ?? 0) > 0) return;
    this.lastOfflineAt.set(userId, Date.now());
    if (this.visibleOnlineUsers.delete(userId)) {
      await this.notifyConnectedFollowers(userId, null, 'offline', null).catch(() => {});
    }
  }

  public static async handleSocketConnected(socketId: string, user: { id: string; username: string; name?: string }): Promise<void> {
    if (!socketId || !user?.id) return;
    const pendingTimer = this.offlineGraceTimers.get(user.id);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.offlineGraceTimers.delete(user.id);
    }
    const sockets = this.userSockets.get(user.id) ?? new Set<string>();
    const wasAlreadyConnected = sockets.size > 0;
    sockets.add(socketId);
    this.userSockets.set(user.id, sockets);
    if (wasAlreadyConnected) return;

    const { snapshot, shouldNotify } = await this.buildSnapshot(user);
    if (!shouldNotify) {
      this.visibleOnlineUsers.delete(user.id);
      return;
    }

    const now = Date.now();
    const prevOffline = this.lastOfflineAt.get(user.id);
    const prevNotified = this.lastNotifiedAt.get(user.id) ?? 0;
    const shouldAlert =
      !pendingTimer &&
      (!this.lastNotifiedAt.has(user.id) ||
        (prevOffline !== undefined && now - prevOffline >= this.AWAY_NOTIFY_THRESHOLD_MS && now - prevNotified >= this.AWAY_NOTIFY_THRESHOLD_MS));

    this.visibleOnlineUsers.set(user.id, snapshot);
    if (shouldAlert) this.lastNotifiedAt.set(user.id, now);
    await this.notifyConnectedFollowers(user.id, snapshot, 'online', shouldAlert ? 'connect' : null).catch(() => {});
  }

  public static async handleUserReturnAfterAway(user: { id: string; username: string; name?: string }, awayDurationMs: number): Promise<void> {
    if (!user?.id || awayDurationMs < this.AWAY_NOTIFY_THRESHOLD_MS) return;
    const now = Date.now();
    if (now - (this.lastNotifiedAt.get(user.id) ?? 0) < this.AWAY_NOTIFY_THRESHOLD_MS) return;
    const { snapshot, shouldNotify } = await this.buildSnapshot(user);
    if (!shouldNotify) return;

    this.visibleOnlineUsers.set(user.id, snapshot);
    this.lastNotifiedAt.set(user.id, now);
    await this.notifyConnectedFollowers(user.id, snapshot, 'online', 'return').catch(() => {});
  }

  public static handleSocketDisconnected(socketId: string, userId: string): void {
    const sockets = this.userSockets.get(userId);
    if (!sockets) return;
    sockets.delete(socketId);
    if (sockets.size > 0) return;
    this.userSockets.delete(userId);
    if (this.OFFLINE_GRACE_MS <= 0) {
      void this.finalizeOffline(userId);
      return;
    }
    const timer = setTimeout(() => { void this.finalizeOffline(userId); }, this.OFFLINE_GRACE_MS);
    this.offlineGraceTimers.set(userId, timer);
  }

  public static async updateVisibilityPreference(user: { id: string; username: string; name?: string }, enabled: boolean): Promise<void> {
    this.notifyPrefCache.set(user.id, enabled);
    if (!enabled) {
      if (this.visibleOnlineUsers.delete(user.id)) {
        await this.notifyConnectedFollowers(user.id, null, 'offline', null).catch(() => {});
      }
      return;
    }
    if ((this.userSockets.get(user.id)?.size ?? 0) > 0) {
      const { snapshot } = await this.buildSnapshot(user);
      this.visibleOnlineUsers.set(user.id, snapshot);
      await this.notifyConnectedFollowers(user.id, snapshot, 'online', null).catch(() => {});
    }
  }

  public static async getOnlineFollowedUsers(viewerId: string, limit?: number): Promise<OnlineFollowedUser[]> {
    const safeLimit = limit === undefined ? 500 : Math.min(Math.max(1, limit), 500);
    const candidateIds = Array.from(this.visibleOnlineUsers.keys()).filter((id) => id !== viewerId);
    if (candidateIds.length === 0) return [];
    const [followingSet, blockedSet] = await Promise.all([
      MongoFollowRepository.filterFollowing(viewerId, candidateIds),
      MongoBlockRepository.getBlockedRelationIds(viewerId),
    ]);
    return candidateIds
      .filter((id) => followingSet.has(id) && !blockedSet.has(id))
      .map((id) => this.visibleOnlineUsers.get(id)!)
      .sort((a, b) => new Date(b.connected_at).getTime() - new Date(a.connected_at).getTime())
      .slice(0, safeLimit);
  }

  public static resetForTests(): void {
    for (const t of this.offlineGraceTimers.values()) clearTimeout(t);
    this.offlineGraceTimers.clear();
    this.userSockets.clear();
    this.visibleOnlineUsers.clear();
    this.lastOfflineAt.clear();
    this.lastNotifiedAt.clear();
    this.notifyPrefCache.clear();
  }
}
