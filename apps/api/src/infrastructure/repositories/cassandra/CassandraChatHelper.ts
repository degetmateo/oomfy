import { v5 as uuidv5 } from 'uuid';
import { MongoMemberRepository } from '../mongo/MongoMemberRepository.js';

const PRIVATE_CHAT_NAMESPACE = '9e74f6c2-5b88-4e20-9a3f-12d8a6b7c401';

export class CassandraChatHelper {
  public static buildPrivatePairKey(userA: string, userB: string): string {
    return [userA.trim().toLowerCase(), userB.trim().toLowerCase()].sort().join(':');
  }

  public static buildPrivateChatId(userA: string, userB: string): string {
    return uuidv5(this.buildPrivatePairKey(userA, userB), PRIVATE_CHAT_NAMESPACE);
  }

  public static toIsoString(val: unknown): string {
    if (val instanceof Date) return val.toISOString();
    if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
      return (val as { toDate: () => Date }).toDate().toISOString();
    }
    if (typeof val === 'string' && val.trim()) {
      const parsed = new Date(val);
      return Number.isNaN(parsed.getTime()) ? val : parsed.toISOString();
    }
    return new Date().toISOString();
  }

  public static buildSortKey(createdAtIso: string, messageId: string): string {
    const parsedMs = Date.parse(createdAtIso);
    const ms = Math.max(0, Number.isFinite(parsedMs) ? parsedMs : Date.now());
    return `${String(ms).padStart(15, '0')}#${messageId}`;
  }

  public static buildSinceSortKey(sinceDate: Date): string {
    const ms = Math.max(0, sinceDate.getTime());
    return `${String(ms).padStart(15, '0')}#\uffff`;
  }

  public static getChatActivityMs(row: Record<string, any>): number {
    const rawLast = this.parseJsonSafe<{ created_at?: string | null } | null>(row.last_message_json, null);
    const lastMs = rawLast?.created_at ? Date.parse(rawLast.created_at) : 0;
    const updatedMs = row.updated_at ? Date.parse(this.toIsoString(row.updated_at)) : 0;
    const createdMs = row.created_at ? Date.parse(this.toIsoString(row.created_at)) : 0;
    return Math.max(
      Number.isFinite(lastMs) ? lastMs : 0,
      Number.isFinite(updatedMs) ? updatedMs : 0,
      Number.isFinite(createdMs) ? createdMs : 0
    );
  }

  public static encodeChatCursor(activityMs: number, chatId: string): string {
    return `${Math.max(0, Math.floor(activityMs))}|${chatId}`;
  }

  public static parseChatCursor(cursor?: string | null): { ts: number; id: string } | null {
    if (!cursor || typeof cursor !== 'string') return null;
    const sep = cursor.indexOf('|');
    if (sep <= 0 || sep >= cursor.length - 1) return null;
    const tsRaw = cursor.slice(0, sep).trim();
    const id = cursor.slice(sep + 1).trim();
    if (!/^\d+$/.test(tsRaw) || !id) return null;
    const ts = Number(tsRaw);
    return Number.isSafeInteger(ts) && ts >= 0 ? { ts, id } : null;
  }

  public static parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
    if (!raw || typeof raw !== 'string') return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  public static async runBounded<T>(items: T[], concurrency: number, fn: (item: T) => Promise<void>): Promise<void> {
    if (items.length === 0) return;
    let idx = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (idx < items.length) {
        const current = items[idx++];
        await fn(current);
      }
    });
    await Promise.all(workers);
  }

  public static async hydrateMembersMap(userIds: string[]): Promise<Map<string, any>> {
    const map = new Map<string, any>();
    const unique = Array.from(new Set(userIds.filter(Boolean)));
    if (unique.length === 0) return map;
    try {
      const members = await MongoMemberRepository.findManyByIds(unique);
      for (const mem of members) {
        map.set(String(mem.id), mem);
        if (mem.username) map.set(mem.username.toLowerCase(), mem);
      }
    } catch { /* ignore when MongoMemberRepository is unavailable in isolated unit tests */ }
    return map;
  }
}
