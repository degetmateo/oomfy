import { SECURITY_ERROR_CODES } from '@oomfy/shared';
import { Environment } from '../../config/Environment.js';
import { RateLimitConfig } from '../../config/RateLimitConfig.js';
import { ForbiddenError } from '../../errors/AppError.js';
import { UrlExtractor } from '../../infrastructure/adapters/UrlExtractor.js';
import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';

interface AgeCacheEntry { createdAtMs: number; expiresAt: number }

const CACHE_TTL_MS = 10 * 60_000;
const MAX_CACHE_ENTRIES = 2000;
const ageCache = new Map<string, AgeCacheEntry>();

export class AccountAgeService {
  public static clearCache(): void {
    ageCache.clear();
  }

  public static async getAccountCreatedAtMs(userId: string): Promise<number | null> {
    const now = Date.now();
    const cached = ageCache.get(userId);
    if (cached && cached.expiresAt > now) return cached.createdAtMs;

    try {
      const { rows } = await PostgresPool.getInstance().query(
        'SELECT created_at FROM members WHERE id = $1 LIMIT 1',
        [userId]
      );
      const raw = rows[0]?.created_at;
      const ms = raw ? new Date(raw).getTime() : NaN;
      if (!Number.isFinite(ms)) return null;
      if (ageCache.size >= MAX_CACHE_ENTRIES) {
        const firstKey = ageCache.keys().next().value;
        if (firstKey) ageCache.delete(firstKey);
      }
      ageCache.set(userId, { createdAtMs: ms, expiresAt: now + CACHE_TTL_MS });
      return ms;
    } catch {
      return null;
    }
  }

  public static async isNewAccount(userId: string, role?: string): Promise<boolean> {
    if (!userId || role === 'admin') return false;
    const createdAtMs = await this.getAccountCreatedAtMs(userId);
    if (createdAtMs === null) return false;
    const ageMs = Date.now() - createdAtMs;
    return ageMs >= 0 && ageMs < RateLimitConfig.NEW_ACCOUNT_HOURS * 3_600_000;
  }

  private static getInternalHosts(): Set<string> {
    const hosts = new Set(['oomfy.online', 'www.oomfy.online', 'api.oomfy.online']);
    try {
      const feHost = new URL(Environment.FRONTEND_URL).hostname.toLowerCase();
      if (feHost) hosts.add(feHost);
    } catch {}
    return hosts;
  }

  public static hasExternalUrls(content: string): boolean {
    if (!content) return false;
    const urls = UrlExtractor.extract(content, 10);
    if (urls.length === 0) return false;
    const internalHosts = this.getInternalHosts();
    return urls.some((raw) => {
      try {
        const host = new URL(raw).hostname.toLowerCase();
        return !internalHosts.has(host) && !host.endsWith('.oomfy.online');
      } catch {
        return false;
      }
    });
  }

  public static async assertNoExternalUrlsIfNewAccount(
    userId: string,
    role: string,
    content: string,
    enforceInTest?: boolean
  ): Promise<void> {
    if (!RateLimitConfig.isAntiAbuseEnforced(enforceInTest) || role === 'admin') return;
    if (!this.hasExternalUrls(content)) return;
    if (await this.isNewAccount(userId, role)) {
      throw new ForbiddenError(
        `Las cuentas nuevas (menos de ${RateLimitConfig.NEW_ACCOUNT_HOURS} horas) no pueden publicar enlaces externos.`,
        SECURITY_ERROR_CODES.NEW_ACCOUNT_EXTERNAL_LINKS_BLOCKED
      );
    }
  }
}
