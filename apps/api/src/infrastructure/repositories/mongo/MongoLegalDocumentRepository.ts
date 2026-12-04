import { LegalDocKey, LegalDocument } from '@oomfy/shared';
import { MongoDatabase } from '../../database/mongo/MongoDatabase.js';

export class MongoLegalDocumentRepository {
  private static col() {
    return MongoDatabase.getDb().collection<any>('legal_documents');
  }

  public static async findByKey(key: LegalDocKey): Promise<LegalDocument | null> {
    const doc = await this.col().findOne({ _id: key as any });
    if (!doc) return null;
    return {
      key,
      title: String(doc.title || ''),
      updated_at_label: String(doc.updated_at_label || ''),
      description: String(doc.description || ''),
      sections: Array.isArray(doc.sections)
        ? doc.sections.map((s: any) => ({
            heading: String(s?.heading || ''),
            paragraphs: Array.isArray(s?.paragraphs) ? s.paragraphs.map(String) : [],
          }))
        : [],
      updated_at: doc.updated_at instanceof Date ? doc.updated_at.toISOString() : String(doc.updated_at || new Date().toISOString()),
      updated_by_username: doc.updated_by_username || null,
    };
  }

  public static async upsert(document: LegalDocument): Promise<LegalDocument> {
    await this.col().updateOne(
      { _id: document.key as any },
      {
        $set: {
          key: document.key,
          title: document.title,
          updated_at_label: document.updated_at_label,
          description: document.description,
          sections: document.sections,
          updated_at: new Date(document.updated_at),
          updated_by_username: document.updated_by_username || null,
        },
      },
      { upsert: true }
    );
    return document;
  }
}
