import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';

const CACHE_TTL_MS = 30_000;

export class ShadowbanVisibilityService {
  private static cache: { ids: Set<string>; expiresAt: number } | null = null;

  public static invalidateCache(): void {
    this.cache = null;
  }

  public static async getShadowbannedUserIds(): Promise<Set<string>> {
    const now = Date.now();
    if (this.cache && this.cache.expiresAt > now) {
      return this.cache.ids;
    }

    try {
      const docs = await MongoDatabase.getDb()
        .collection('members')
        .find({ is_shadowbanned: true }, { projection: { _id: 1, id: 1 } })
        .toArray();
      const ids = new Set<string>();
      for (const doc of docs) {
        if (doc.id) ids.add(String(doc.id).toLowerCase());
        if (doc._id) ids.add(String(doc._id).toLowerCase());
      }
      this.cache = { ids, expiresAt: now + CACHE_TTL_MS };
      return ids;
    } catch {
      return this.cache?.ids ?? new Set<string>();
    }
  }

  public static async getExcludedIdsForViewer(viewerId?: string): Promise<string[]> {
    const all = await this.getShadowbannedUserIds();
    if (all.size === 0) return [];
    const viewerLower = viewerId ? viewerId.toLowerCase() : '';
    const out: string[] = [];
    for (const id of all) {
      if (viewerLower && id === viewerLower) continue;
      out.push(id);
    }
    return out;
  }

  public static async isUserShadowbanned(userId?: string | null): Promise<boolean> {
    if (!userId) return false;
    const all = await this.getShadowbannedUserIds();
    return all.has(String(userId).toLowerCase());
  }

  public static async syncShadowbanStatus(userId: string, isShadowbanned: boolean): Promise<void> {
    await MongoMemberRepository.setShadowbanned(userId, isShadowbanned);
    this.invalidateCache();
  }
}
