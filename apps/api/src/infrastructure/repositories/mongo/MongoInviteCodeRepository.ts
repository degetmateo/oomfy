import { InviteCodeRecord, InviteCodeStatus, Role } from '@oomfy/shared';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';
import { MongoIdHelper } from './MongoIdHelper.js';

export interface NewInviteDoc {
  id: string;
  code: string;
  created_by_id: string;
  created_by_username: string;
  created_by_role: Role;
  is_admin_created: boolean;
  created_at: Date;
}

export class MongoInviteCodeRepository {
  private static col() {
    return MongoDatabase.getDb().collection<any>('invite_codes');
  }

  public static toDomain(doc: any): InviteCodeRecord {
    const status: InviteCodeStatus = doc.used_by_id ? 'used' : doc.revoked_at ? 'revoked' : 'available';
    return {
      id: doc._id ? doc._id.toString() : String(doc.id),
      code: String(doc.code),
      status,
      created_by_id: doc.created_by_id ? doc.created_by_id.toString() : '',
      created_by_username: String(doc.created_by_username || ''),
      created_by_role: (doc.created_by_role || 'member') as Role,
      is_admin_created: Boolean(doc.is_admin_created),
      used_by_id: doc.used_by_id ? doc.used_by_id.toString() : null,
      used_by_username: doc.used_by_username || null,
      used_at: doc.used_at ? new Date(doc.used_at).toISOString() : null,
      revoked_at: doc.revoked_at ? new Date(doc.revoked_at).toISOString() : null,
      created_at: doc.created_at ? new Date(doc.created_at).toISOString() : new Date().toISOString(),
    };
  }

  public static async createMany(docs: NewInviteDoc[]): Promise<InviteCodeRecord[]> {
    if (docs.length === 0) return [];
    const payload = docs.map((d) => ({
      _id: MongoIdHelper.toMongoId(d.id), id: d.id, code: d.code.trim().toUpperCase(),
      created_by_id: MongoIdHelper.toMongoId(d.created_by_id), created_by_username: d.created_by_username,
      created_by_role: d.created_by_role, is_admin_created: d.is_admin_created,
      used_by_id: null, used_by_username: null, used_at: null, revoked_at: null, created_at: d.created_at,
    }));
    await this.col().insertMany(payload);
    return payload.map(this.toDomain);
  }

  public static async findById(id: string): Promise<InviteCodeRecord | null> {
    const doc = await this.col().findOne(MongoIdHelper.idFilter(id));
    return doc ? this.toDomain(doc) : null;
  }

  public static async claimAtomically(code: string, userId: string, username: string): Promise<InviteCodeRecord | null> {
    const doc = await this.col().findOneAndUpdate(
      { code: code.trim().toUpperCase(), used_by_id: null, revoked_at: null },
      { $set: { used_by_id: MongoIdHelper.toMongoId(userId), used_by_username: username, used_at: new Date() } },
      { returnDocument: 'after' }
    );
    return doc ? this.toDomain(doc) : null;
  }

  public static async releaseClaim(code: string, userId: string): Promise<void> {
    await this.col().updateOne(
      { code: code.trim().toUpperCase(), used_by_id: { $in: MongoIdHelper.idVariants(userId) } },
      { $set: { used_by_id: null, used_by_username: null, used_at: null } }
    );
  }

  public static async findLatestMemberInviteSince(userId: string, sinceDate: Date | null): Promise<InviteCodeRecord | null> {
    const query: any = { created_by_id: { $in: MongoIdHelper.idVariants(userId) }, is_admin_created: false };
    if (sinceDate) query.created_at = { $gt: sinceDate };
    const doc = await this.col().find(query).sort({ created_at: -1 }).limit(1).next();
    return doc ? this.toDomain(doc) : null;
  }

  public static async listByCreator(userId: string, limit = 50): Promise<InviteCodeRecord[]> {
    const docs = await this.col().find({ created_by_id: { $in: MongoIdHelper.idVariants(userId) } }).sort({ created_at: -1 }).limit(limit).toArray();
    return docs.map(this.toDomain);
  }

  public static async listAdmin(filters: { status?: string; creator_username?: string | null; limit?: number }): Promise<InviteCodeRecord[]> {
    const query: any = {};
    if (filters.status === 'available') { query.used_by_id = null; query.revoked_at = null; }
    else if (filters.status === 'used') { query.used_by_id = { $ne: null }; }
    else if (filters.status === 'revoked') { query.revoked_at = { $ne: null }; query.used_by_id = null; }
    if (filters.creator_username?.trim()) {
      query.created_by_username = { $regex: new RegExp(`^${MongoIdHelper.escapeRegex(filters.creator_username.trim())}$`, 'i') };
    }
    const docs = await this.col().find(query).sort({ created_at: -1 }).limit(filters.limit || 50).toArray();
    return docs.map(this.toDomain);
  }

  public static async revokeById(id: string): Promise<boolean> {
    const res = await this.col().updateOne({ ...MongoIdHelper.idFilter(id), used_by_id: null, revoked_at: null }, { $set: { revoked_at: new Date() } });
    return (res.modifiedCount ?? 0) > 0;
  }

  public static async countUsedByCreatorIds(userIds: string[]): Promise<Map<string, number>> {
    if (userIds.length === 0) return new Map();
    const variants = userIds.flatMap((id) => MongoIdHelper.idVariants(id));
    const rows = await this.col().aggregate([
      { $match: { created_by_id: { $in: variants }, used_by_id: { $ne: null } } },
      { $group: { _id: '$created_by_id', count: { $sum: 1 } } },
    ]).toArray();
    const map = new Map<string, number>();
    for (const r of rows) if (r._id) map.set(r._id.toString(), Number(r.count || 0));
    return map;
  }
}
