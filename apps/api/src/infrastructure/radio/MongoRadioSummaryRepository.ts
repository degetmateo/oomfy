import { RadioSessionSummary } from '@oomfy/shared';
import { MongoDatabase } from '../database/mongo/MongoDatabase.js';

export class MongoRadioSummaryRepository {
  public static async save(summary: RadioSessionSummary): Promise<void> {
    try {
      const db = MongoDatabase.getDb();
      if (!db) return;
      await db.collection('radio_summaries').insertOne({
        ...summary,
        savedAt: new Date(),
      });
    } catch {
      // Registro liviano opcional: ignorar si Mongo no está inicializado (e.g. pruebas aisladas)
    }
  }
}
