import { CassandraDatabase } from './CassandraDatabase.js';
import { ALL_CASSANDRA_TABLE_SPECS } from './CassandraSchemas.js';
import { MongoToCassandraChatMigrator } from './MongoToCassandraChatMigrator.js';
import { CassandraChatLastMessageReconciler } from './CassandraChatLastMessageReconciler.js';

export class CassandraMigrationRunner {
  private static ensured = false;
  private static ensurePromise: Promise<void> | null = null;

  public static resetForTest(): void {
    this.ensured = false;
    this.ensurePromise = null;
  }

  public static async ensureTables(): Promise<void> {
    if (this.ensured) return;
    if (!this.ensurePromise) {
      this.ensurePromise = (async () => {
        const db = await CassandraDatabase.connect();
        await Promise.all(
          ALL_CASSANDRA_TABLE_SPECS.map((spec) =>
            db.createTable(spec.name, { definition: spec.definition as any, ifNotExists: true })
          )
        );
        this.ensured = true;
      })().finally(() => {
        this.ensurePromise = null;
      });
    }
    return this.ensurePromise;
  }

  public static async run() {
    await this.ensureTables();
    const migrated = await MongoToCassandraChatMigrator.run();
    const reconciled = await CassandraChatLastMessageReconciler.run();
    const verified = await MongoToCassandraChatMigrator.verify();
    return { migrated, reconciled, verified };
  }
}
