import { PublicUser } from '@oomfy/shared';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';
import { MongoIdHelper } from './MongoIdHelper.js';
import { MongoFollowRepository } from './MongoFollowRepository.js';
import { MemberUpsertInput, MongoMemberMapper } from './MongoMemberMapper.js';

const ACTIVE_MEMBER_FILTER = { status: { $nin: ['suspended', 'pending'] } };

export class MongoMemberRepository {
  private static getCollection() {
    return MongoDatabase.getDb().collection<any>('members');
  }

  public static async createOrUpdate(user: MemberUpsertInput): Promise<void> {
    await this.getCollection().updateOne(MongoIdHelper.idFilter(user.id), MongoMemberMapper.buildUpsertOps(user), { upsert: true });
  }

  public static async setPinnedPublication(id: string, publicationId: string | null): Promise<void> {
    const pinnedVal = publicationId ? MongoIdHelper.toMongoId(publicationId) : null;
    await this.getCollection().updateOne(MongoIdHelper.idFilter(id), { $set: { pinned_publication_id: pinnedVal } });
  }

  public static async acceptTerms(userId: string): Promise<PublicUser | null> {
    await this.getCollection().updateOne(MongoIdHelper.idFilter(userId), { $set: { terms_accepted: true, terms_accepted_at: new Date().toISOString() } });
    return this.findById(userId);
  }

  public static async setTopicsOnboardedAt(userId: string, iso: string): Promise<void> {
    await this.getCollection().updateOne(MongoIdHelper.idFilter(userId), { $set: { topics_onboarded_at: iso } });
  }

  public static async setInviteCooldownResetAt(userId: string, iso: string): Promise<void> {
    await this.getCollection().updateOne(MongoIdHelper.idFilter(userId), { $set: { invite_cooldown_reset_at: iso } });
  }

  public static async setBadges(userId: string, badges: string[]): Promise<void> {
    await this.getCollection().updateOne(MongoIdHelper.idFilter(userId), { $set: { badges } });
  }

  public static async setChatPrivacy(userId: string, chatPrivacy: PublicUser['chat_privacy']): Promise<void> {
    await this.getCollection().updateOne(MongoIdHelper.idFilter(userId), { $set: { chat_privacy: chatPrivacy } });
  }

  public static async setNotifyFollowersOnConnect(userId: string, enabled: boolean): Promise<void> {
    await this.getCollection().updateOne(MongoIdHelper.idFilter(userId), { $set: { notify_followers_on_connect: enabled } });
  }

  public static async setShadowbanned(userId: string, isShadowbanned: boolean): Promise<void> {
    await this.getCollection().updateOne(MongoIdHelper.idFilter(userId), { $set: { is_shadowbanned: isShadowbanned } });
  }

  public static async getRawInviteMeta(userId: string): Promise<{ invite_cooldown_reset_at?: string | null } | null> {
    return this.getCollection().findOne(MongoIdHelper.idFilter(userId), { projection: { invite_cooldown_reset_at: 1 } });
  }

  public static async findByUsername(username: string): Promise<PublicUser | null> {
    const doc = await this.getCollection().findOne({ username: { $regex: new RegExp(`^${MongoIdHelper.escapeRegex(username)}$`, 'i') }, ...ACTIVE_MEMBER_FILTER });
    return doc ? MongoMemberMapper.toDomain(doc) : null;
  }

  public static async findManyByUsernames(usernames: string[]): Promise<PublicUser[]> {
    const unique = Array.from(new Set(usernames.map((u) => u.trim().toLowerCase()).filter(Boolean)));
    if (unique.length === 0) return [];
    const regexes = unique.map((u) => new RegExp(`^${MongoIdHelper.escapeRegex(u)}$`, 'i'));
    const docs = await this.getCollection()
      .find({ $and: [ACTIVE_MEMBER_FILTER, { $or: regexes.map((r) => ({ username: { $regex: r } })) }] })
      .toArray();
    return docs.map(MongoMemberMapper.toDomain);
  }

  public static async findById(id: string): Promise<PublicUser | null> {
    const doc = await this.getCollection().findOne({ ...MongoIdHelper.idFilter(id), ...ACTIVE_MEMBER_FILTER });
    return doc ? MongoMemberMapper.toDomain(doc) : null;
  }

  public static async findRawById(id: string): Promise<PublicUser | null> {
    const doc = await this.getCollection().findOne(MongoIdHelper.idFilter(id));
    return doc ? MongoMemberMapper.toDomain(doc) : null;
  }

  public static async findManyByIds(ids: string[]): Promise<PublicUser[]> {
    if (ids.length === 0) return [];
    const allFilters = ids.flatMap((id) => MongoIdHelper.idFilter(id).$or);
    const docs = await this.getCollection().find({ $or: allFilters }).toArray();
    return docs.map(MongoMemberMapper.toDomain);
  }

  public static async findActiveByIds(ids: string[]): Promise<PublicUser[]> {
    if (ids.length === 0) return [];
    const allFilters = ids.flatMap((id) => MongoIdHelper.idFilter(id).$or);
    const docs = await this.getCollection().find({ $and: [{ $or: allFilters }, ACTIVE_MEMBER_FILTER] }).toArray();
    return docs.map(MongoMemberMapper.toDomain);
  }

  public static async findRawByIds(ids: string[]): Promise<PublicUser[]> {
    return this.findManyByIds(ids);
  }

  public static async findIdsByName(term: string, limit = 200): Promise<string[]> {
    const regex = new RegExp(MongoIdHelper.escapeRegex(term), 'i');
    const docs = await this.getCollection().find({ name: regex }, { projection: { _id: 1, id: 1 } }).limit(limit).toArray();
    return docs.map((d) => (d._id ? d._id.toString() : String(d.id))).filter(Boolean);
  }

  public static async getRawMediaUrls(identifier: string): Promise<{ icon_url: string | null; banner_url: string | null }> {
    const isId = /^[0-9a-f-]{36}$/i.test(identifier) || /^\d+$/.test(identifier);
    const filter = isId ? { ...MongoIdHelper.idFilter(identifier), ...ACTIVE_MEMBER_FILTER } : { username: { $regex: new RegExp(`^${MongoIdHelper.escapeRegex(identifier)}$`, 'i') }, ...ACTIVE_MEMBER_FILTER };
    const doc = await this.getCollection().findOne(filter, { projection: { icon_url: 1, 'icon.url': 1, banner_url: 1, 'banner.url': 1 } });
    return { icon_url: doc?.icon_url || doc?.icon?.url || null, banner_url: doc?.banner_url || doc?.banner?.url || null };
  }

  public static async search(term: string, limit: number = 20): Promise<PublicUser[]> {
    const regex = new RegExp(MongoIdHelper.escapeRegex(term), 'i');
    const safeLimit = Math.min(Math.max(1, limit || 20), 50);
    const docs = await this.getCollection()
      .find({ $and: [ACTIVE_MEMBER_FILTER, { $or: [{ username: regex }, { name: regex }, { bio: regex }] }] })
      .limit(safeLimit).toArray();
    return docs.map(MongoMemberMapper.toDomain);
  }

  public static async findSuggested(limit: number = 5, currentUserId?: string): Promise<PublicUser[]> {
    const query: any = { ...ACTIVE_MEMBER_FILTER };
    if (currentUserId) {
      const excludeIds: any[] = [currentUserId, MongoIdHelper.toMongoId(currentUserId)].filter(Boolean);
      for (const fid of await MongoFollowRepository.getFollowedUserIds(currentUserId)) {
        excludeIds.push(fid, MongoIdHelper.toMongoId(fid));
      }
      query._id = { $nin: excludeIds.filter(Boolean) };
      query.id = { $nin: excludeIds.filter(Boolean).map(String) };
    }
    const safeLimit = Math.min(Math.max(1, limit || 5), 30);
    const docs = await this.getCollection().find(query).sort({ follower_count: -1, publication_count: -1 }).limit(safeLimit).toArray();
    return docs.map(MongoMemberMapper.toDomain);
  }

  public static async incrementCounters(id: string, inc: Partial<Record<'follower_count' | 'followed_count' | 'publication_count', number>>): Promise<void> {
    const filter = MongoIdHelper.idFilter(id);
    await this.getCollection().updateOne(filter, { $inc: inc });
    if (Object.values(inc).some((v) => typeof v === 'number' && v < 0)) {
      await this.getCollection().updateOne(filter, { $max: { follower_count: 0, followed_count: 0, publication_count: 0 } });
    }
  }

  public static async deleteById(id: string): Promise<void> {
    await this.getCollection().deleteOne(MongoIdHelper.idFilter(id));
  }
}
