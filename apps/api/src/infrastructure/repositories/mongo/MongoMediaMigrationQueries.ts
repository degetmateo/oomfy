import {
  MediaMigrationJobSummary,
  MediaMigrationKind,
  MediaMigrationKindBreakdown,
  MediaMigrationStatsResponse,
  MediaMigrationStatus,
} from '@oomfy/shared';
import { MongoIdHelper } from './MongoIdHelper.js';
import { MediaMigrationJobDoc, MongoMediaMigrationRepository } from './MongoMediaMigrationRepository.js';

const ALL_KINDS: MediaMigrationKind[] = ['publication_image', 'member_icon', 'member_banner', 'chat_media', 'emote'];

function toIso(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

export class MongoMediaMigrationQueries {
  public static toSummary(doc: MediaMigrationJobDoc): MediaMigrationJobSummary {
    return {
      id: String(doc.id || doc._id),
      kind: doc.kind,
      entity_id: String(doc.entity_id),
      status: doc.status,
      cloudinary_public_id: doc.cloudinary_public_id,
      cloudinary_url: doc.cloudinary_url,
      imgbb_url: doc.imgbb_url || null,
      size_bytes: Number(doc.size_bytes) || 0,
      attempts: Number(doc.attempts) || 0,
      max_attempts: Number(doc.max_attempts) || 8,
      last_error: doc.last_error || null,
      created_at: toIso(doc.created_at) || new Date().toISOString(),
      updated_at: toIso(doc.updated_at) || new Date().toISOString(),
      next_attempt_at: toIso(doc.next_attempt_at),
      migrated_at: toIso(doc.migrated_at),
      cloudinary_delete_after: toIso(doc.cloudinary_delete_after),
      completed_at: toIso(doc.completed_at),
    };
  }

  public static async getAggregatedMetrics(): Promise<Pick<MediaMigrationStatsResponse, 'counts' | 'by_kind' | 'storage'>> {
    const col = MongoMediaMigrationRepository.getCollection();
    const rows = await col
      .aggregate<{ _id: { status: MediaMigrationStatus; kind: MediaMigrationKind }; count: number; bytes: number }>([
        { $group: { _id: { status: '$status', kind: '$kind' }, count: { $sum: 1 }, bytes: { $sum: { $ifNull: ['$size_bytes', 0] } } } },
      ])
      .toArray();

    const counts: MediaMigrationStatsResponse['counts'] = {
      pending_migration: 0, migrating: 0, migrated_grace: 0, completed: 0, failed: 0, cancelled: 0, total_jobs: 0,
    };
    const by_kind = Object.fromEntries(
      ALL_KINDS.map((k) => [k, { total: 0, pending: 0, grace: 0, completed: 0, failed: 0 }])
    ) as Record<MediaMigrationKind, MediaMigrationKindBreakdown>;

    let activeBytes = 0;
    let graceBytes = 0;
    let freedBytes = 0;

    for (const row of rows) {
      const { status, kind } = row._id;
      const n = Number(row.count) || 0;
      const b = Number(row.bytes) || 0;
      if (status in counts) counts[status] += n;
      counts.total_jobs += n;

      if (by_kind[kind]) {
        by_kind[kind].total += n;
        if (status === 'pending_migration' || status === 'migrating') by_kind[kind].pending += n;
        else if (status === 'migrated_grace') by_kind[kind].grace += n;
        else if (status === 'completed') by_kind[kind].completed += n;
        else if (status === 'failed') by_kind[kind].failed += n;
      }

      if (status === 'pending_migration' || status === 'migrating' || status === 'failed') activeBytes += b;
      else if (status === 'migrated_grace') graceBytes += b;
      else if (status === 'completed' || status === 'cancelled') freedBytes += b;
    }

    return {
      counts,
      by_kind,
      storage: {
        cloudinary_active_bytes: activeBytes,
        cloudinary_grace_bytes: graceBytes,
        cloudinary_freed_bytes: freedBytes,
        total_tracked_bytes: activeBytes + graceBytes + freedBytes,
      },
    };
  }

  public static async listJobs(filters: {
    status?: MediaMigrationStatus | null;
    kind?: MediaMigrationKind | null;
    limit?: number;
    offset?: number;
  }): Promise<{ items: MediaMigrationJobSummary[]; total: number }> {
    const query: Record<string, any> = {};
    if (filters.status) query.status = filters.status;
    if (filters.kind) query.kind = filters.kind;
    const limit = Math.min(Math.max(1, filters.limit || 30), 100);
    const offset = Math.max(0, filters.offset || 0);
    const col = MongoMediaMigrationRepository.getCollection();
    const [docs, total] = await Promise.all([
      col.find(query).sort({ created_at: -1 }).skip(offset).limit(limit).toArray(),
      col.countDocuments(query),
    ]);
    return { items: docs.map((d) => this.toSummary(d)), total };
  }

  public static async retryAllFailed(): Promise<number> {
    const col = MongoMediaMigrationRepository.getCollection();
    const now = new Date();
    const [pendingRes, graceRes] = await Promise.all([
      col.updateMany(
        { status: 'failed', imgbb_url: null },
        { $set: { status: 'pending_migration', attempts: 0, last_error: null, locked_until: null, next_attempt_at: now, updated_at: now } }
      ),
      col.updateMany(
        { status: 'failed', imgbb_url: { $ne: null } },
        { $set: { status: 'migrated_grace', attempts: 0, last_error: null, locked_until: null, cloudinary_delete_after: now, updated_at: now } }
      ),
    ]);
    return (pendingRes.modifiedCount || 0) + (graceRes.modifiedCount || 0);
  }

  public static async retryJobById(id: string): Promise<MediaMigrationJobSummary | null> {
    const col = MongoMediaMigrationRepository.getCollection();
    const doc = await col.findOne(MongoIdHelper.idFilter(id));
    if (!doc || (doc.status !== 'failed' && doc.status !== 'cancelled')) return null;
    const now = new Date();
    const targetStatus: MediaMigrationStatus = doc.imgbb_url ? 'migrated_grace' : 'pending_migration';
    const updated = await col.findOneAndUpdate(
      MongoIdHelper.idFilter(id),
      {
        $set: {
          status: targetStatus,
          attempts: 0,
          last_error: null,
          locked_until: null,
          updated_at: now,
          ...(targetStatus === 'pending_migration' ? { next_attempt_at: now } : { cloudinary_delete_after: now }),
        },
      },
      { returnDocument: 'after' }
    );
    return updated ? this.toSummary(updated) : null;
  }
}
