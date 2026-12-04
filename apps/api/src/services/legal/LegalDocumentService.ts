import { AdminUpdateLegalDocInput, LegalDocKey, LegalDocument } from '@oomfy/shared';
import { MongoDatabase } from '../../infrastructure/database/mongo/MongoDatabase.js';
import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';
import { MongoLegalDocumentRepository } from '../../infrastructure/repositories/mongo/MongoLegalDocumentRepository.js';

const CACHE_TTL_MS = 60_000;

function formatSpanishMonthYear(date: Date): string {
  try {
    const formatted = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(date);
    return `Última actualización: ${formatted.toLowerCase()}`;
  } catch {
    return `Última actualización: ${date.toISOString().slice(0, 10)}`;
  }
}

export class LegalDocumentService {
  private static cache = new Map<LegalDocKey, { doc: LegalDocument | null; expiresAt: number }>();

  public static clearCache(key?: LegalDocKey): void {
    if (key) this.cache.delete(key);
    else this.cache.clear();
  }

  public static async getDocument(key: LegalDocKey): Promise<LegalDocument | null> {
    const entry = this.cache.get(key);
    if (entry && entry.expiresAt > Date.now()) {
      return entry.doc;
    }
    const doc = await MongoLegalDocumentRepository.findByKey(key);
    this.cache.set(key, { doc, expiresAt: Date.now() + CACHE_TTL_MS });
    return doc;
  }

  public static async updateDocument(
    key: LegalDocKey,
    input: AdminUpdateLegalDocInput,
    adminUsername: string
  ): Promise<{ document: LegalDocument; reacceptance_requested: boolean }> {
    const now = new Date();
    const document: LegalDocument = {
      key,
      title: input.title.trim(),
      updated_at_label: input.updated_at_label?.trim() || formatSpanishMonthYear(now),
      description: input.description.trim(),
      sections: input.sections.map((s) => ({
        heading: s.heading.trim(),
        paragraphs: s.paragraphs.map((p) => p.trim()).filter(Boolean),
      })),
      updated_at: now.toISOString(),
      updated_by_username: adminUsername,
    };

    await MongoLegalDocumentRepository.upsert(document);
    this.cache.set(key, { doc: document, expiresAt: Date.now() + CACHE_TTL_MS });

    const requireReacceptance = Boolean(input.require_reacceptance);
    if (requireReacceptance) {
      await Promise.all([
        PostgresPool.getInstance().query("UPDATE members SET terms_accepted = FALSE, updated_at = NOW() WHERE role <> 'admin'"),
        MongoDatabase.getDb().collection('members').updateMany({ role: { $ne: 'admin' } }, { $set: { terms_accepted: false } }),
      ]);
    }

    return { document, reacceptance_requested: requireReacceptance };
  }
}
