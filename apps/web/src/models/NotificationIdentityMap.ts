import { Notification, PublicUser } from '@oomfy/shared';
import { ObservableSubject, Listener } from './ObservableSubject.js';
import { userIdentityMap } from './UserIdentityMap.js';
import { publicationIdentityMap } from './PublicationIdentityMap.js';
import {
  compareNotificationsDesc, findMatchingNotificationId, getNotificationGroupKey,
  mergeNotificationEntity, NotificationPagination, safeNotifTimeMs, syncNotificationActor,
} from './notificationModelHelpers.js';

export interface IngestPageOptions {
  hasMore?: boolean;
  nextCursor?: string | null;
  isAuthoritative?: boolean;
  reconcileDeletions?: boolean;
}

export class NotificationIdentityMap {
  private static readonly MAX_NOTIFICATIONS = 500;
  private static instance: NotificationIdentityMap;
  private byId = new Map<string, Notification>();
  private realtimeAtById = new Map<string, number>();
  private receivedSeqById = new Map<string, number>();
  private seqCounter = 0;
  private listCache: Notification[] = [];
  private pendingCount: number | null = null;
  private listFetchedAt = 0;
  private lastMarkedReadAt = 0;
  private hasLoadedDeeperPages = false;
  private paginationCache: NotificationPagination = { hasMore: false, nextCursor: null };
  private subject = new ObservableSubject();

  private constructor() { userIdentityMap.onUserSynced((u) => this.syncSender(u)); }
  public static getInstance(): NotificationIdentityMap { return (this.instance ??= new NotificationIdentityMap()); }

  private rebuildCache(): void {
    const sorted = Array.from(this.byId.values()).sort((a, b) => compareNotificationsDesc(a, b, this.receivedSeqById));
    if (sorted.length > NotificationIdentityMap.MAX_NOTIFICATIONS) {
      const kept = sorted.slice(0, NotificationIdentityMap.MAX_NOTIFICATIONS);
      for (const dropped of sorted.slice(NotificationIdentityMap.MAX_NOTIFICATIONS)) {
        this.byId.delete(dropped.id); this.realtimeAtById.delete(dropped.id); this.receivedSeqById.delete(dropped.id);
      }
      this.listCache = kept;
      return;
    }
    this.listCache = sorted;
  }

  public getNotifications(): Notification[] { return this.listCache; }
  public getPendingCount(): number { return this.pendingCount ?? 0; }
  public getAuthoritativePendingCount(): number | null { return this.pendingCount; }
  public getPagination(): NotificationPagination { return this.paginationCache; }
  public hasFetchedList(): boolean { return this.listFetchedAt > 0; }
  public isListStale(ttlMs = 15_000): boolean { return this.listFetchedAt === 0 || Date.now() - this.listFetchedAt >= ttlMs; }
  public subscribeList(l: Listener): () => void { return this.subject.subscribe('__list__', l); }
  public subscribeCount(l: Listener): () => void { return this.subject.subscribe('__count__', l); }
  public subscribePagination(l: Listener): () => void { return this.subject.subscribe('__pagination__', l); }
  public subscribeGlobal(l: Listener): () => void { return this.subject.subscribeGlobal(l); }

  private ingestRelatedEntities(items: Notification[], fetchedAt: number): void {
    const users = items.flatMap((n) => [n.sender, ...(n.actors || [])]).filter((s) => Boolean(s?.username)) as unknown as PublicUser[];
    if (users.length > 0) userIdentityMap.ingest(users, fetchedAt, false);
    const pubs = items.map((n) => n.target_publication).filter(Boolean);
    if (pubs.length > 0) publicationIdentityMap.ingest(pubs, fetchedAt);
  }

  public ingestPage(
    items: Notification[],
    pendingCount?: number,
    append = false,
    fetchedAt = Date.now(),
    options: IngestPageOptions = {}
  ): void {
    const isAuthoritative = options.isAuthoritative ?? fetchedAt > 0;
    this.ingestRelatedEntities(items, isAuthoritative ? fetchedAt : 0);

    const incomingIds = new Set<string>();
    const incomingGroupKeys = new Set<string>();
    let pageFloorTs = Number.POSITIVE_INFINITY;

    for (const incoming of items) {
      if (!incoming?.id) continue;
      incomingIds.add(incoming.id);
      const gk = getNotificationGroupKey(incoming);
      if (gk) incomingGroupKeys.add(gk);
      const ts = safeNotifTimeMs(incoming.created_at);
      if (ts > 0 && ts < pageFloorTs) pageFloorTs = ts;

      const matchId = findMatchingNotificationId(this.byId, incoming);
      const existing = matchId ? this.byId.get(matchId) : undefined;
      const existingRealtimeAt = matchId ? (this.realtimeAtById.get(matchId) ?? 0) : 0;
      const merged = mergeNotificationEntity(existing, incoming, { isAuthoritative, fetchedAt, lastMarkedReadAt: this.lastMarkedReadAt, existingRealtimeAt });

      if (matchId && matchId !== incoming.id) {
        this.byId.delete(matchId); this.realtimeAtById.delete(matchId); this.receivedSeqById.delete(matchId);
      }
      this.byId.set(merged.id, merged);
      if (existingRealtimeAt > 0) this.realtimeAtById.set(merged.id, existingRealtimeAt);
      if (!this.receivedSeqById.has(merged.id)) this.receivedSeqById.set(merged.id, ++this.seqCounter);
    }

    if (!append && isAuthoritative && options.reconcileDeletions) {
      const safeThreshold = fetchedAt - 15_000;
      const reconcileAll = items.length === 0 && options.hasMore === false;
      for (const [id, n] of Array.from(this.byId.entries())) {
        const gk = getNotificationGroupKey(n);
        if (incomingIds.has(id) || (gk && incomingGroupKeys.has(gk))) continue;
        const rtAt = this.realtimeAtById.get(id) ?? 0;
        const createdMs = safeNotifTimeMs(n.created_at);
        if (rtAt >= safeThreshold || createdMs >= safeThreshold) continue;
        if (reconcileAll || createdMs >= pageFloorTs) {
          this.byId.delete(id); this.realtimeAtById.delete(id); this.receivedSeqById.delete(id);
        }
      }
    }

    if (isAuthoritative) {
      this.listFetchedAt = Math.max(this.listFetchedAt, fetchedAt);
      if (append) this.hasLoadedDeeperPages = true;
    }

    if (typeof pendingCount === 'number') {
      if ((isAuthoritative && this.lastMarkedReadAt < fetchedAt) || (!isAuthoritative && this.pendingCount === null)) {
        this.pendingCount = Math.max(0, pendingCount);
      }
    }

    if (typeof options.hasMore === 'boolean') {
      if (append || !this.hasLoadedDeeperPages || options.hasMore === false) {
        this.paginationCache = { hasMore: options.hasMore, nextCursor: options.nextCursor ?? null };
      }
    }

    this.rebuildCache();
    this.subject.notifyMany(['__list__', '__count__', '__pagination__']);
  }

  public prependRealtime(notif: Notification): void {
    if (!notif?.id) return;
    const now = Date.now();
    this.ingestRelatedEntities([notif], now);
    const matchId = findMatchingNotificationId(this.byId, notif);
    const existing = matchId ? this.byId.get(matchId) : undefined;
    const wasPending = existing?.status === 'pending';
    const merged = mergeNotificationEntity(existing, notif, {
      isAuthoritative: true, fetchedAt: now, lastMarkedReadAt: 0, existingRealtimeAt: 0,
    });
    if (matchId && matchId !== notif.id) {
      this.byId.delete(matchId); this.realtimeAtById.delete(matchId); this.receivedSeqById.delete(matchId);
    }
    this.byId.set(merged.id, merged);
    this.realtimeAtById.set(merged.id, now);
    this.receivedSeqById.set(merged.id, ++this.seqCounter);
    if (merged.status !== 'seen' && !wasPending) this.pendingCount = (this.pendingCount ?? 0) + 1;
    this.rebuildCache();
    this.subject.notifyMany(['__list__', '__count__']);
  }

  public protectRealtimeIds(ids: string[], now = Date.now()): void {
    for (const id of ids) {
      if (id) this.realtimeAtById.set(id, now);
    }
  }

  public setPendingCount(count: number, fetchedAt = Date.now()): void {
    if (this.lastMarkedReadAt >= fetchedAt) return;
    const next = Math.max(0, count);
    if (next === this.pendingCount) return;
    this.pendingCount = next;
    this.subject.notify('__count__');
  }

  public markAllSeen(): void {
    this.lastMarkedReadAt = Date.now();
    for (const [id, n] of this.byId.entries()) if (n.status !== 'seen') this.byId.set(id, { ...n, status: 'seen' });
    this.pendingCount = 0;
    this.rebuildCache();
    this.subject.notifyMany(['__list__', '__count__']);
  }

  private syncSender(user: PublicUser): void {
    let changed = false;
    for (const [id, n] of this.byId.entries()) {
      const patched = syncNotificationActor(n, user);
      if (patched) { this.byId.set(id, patched); changed = true; }
    }
    if (changed) { this.rebuildCache(); this.subject.notify('__list__'); }
  }

  public clear(): void {
    this.byId.clear(); this.realtimeAtById.clear(); this.receivedSeqById.clear();
    this.seqCounter = 0; this.listCache = []; this.pendingCount = null;
    this.listFetchedAt = 0; this.lastMarkedReadAt = 0; this.hasLoadedDeeperPages = false;
    this.paginationCache = { hasMore: false, nextCursor: null };
    this.subject.notifyMany(['__list__', '__count__', '__pagination__']);
  }
}

export const notificationIdentityMap = NotificationIdentityMap.getInstance();
