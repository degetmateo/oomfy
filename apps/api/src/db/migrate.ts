import { PostgresMigrationRunner } from '../infrastructure/database/postgres/PostgresMigrationRunner.js';
import { MongoMigrationRunner } from '../infrastructure/database/mongo/MongoMigrationRunner.js';
import { DataSplitMigrationService } from '../infrastructure/database/mongo/DataSplitMigrationService.js';
import { PostgresPool } from '../infrastructure/database/postgres/PostgresPool.js';
import { MongoDatabase } from '../infrastructure/database/mongo/MongoDatabase.js';
import { CassandraDatabase } from '../infrastructure/database/cassandra/CassandraDatabase.js';
import { CassandraMigrationRunner } from '../infrastructure/database/cassandra/CassandraMigrationRunner.js';

async function migrate() {
  console.log('🚀 Iniciando proceso de migraciones para Oomfy...');
  try {
    await PostgresMigrationRunner.run({ maxFile: '009_invite_codes_and_unique_identity.sql' });
    await MongoDatabase.connect();
    await MongoMigrationRunner.ensureIndexes();
    await DataSplitMigrationService.run();
    await PostgresMigrationRunner.run();
    await MongoMigrationRunner.run();
    if (CassandraDatabase.isConfigured()) {
      await CassandraDatabase.connect();
      const { migrated, verified } = await CassandraMigrationRunner.run();
      console.log('🟩 Migración Cassandra:', { migrated, verified });
    }
    console.log('✅ Todas las migraciones fueron ejecutadas correctamente.');
  } catch (error) {
    console.error('❌ Error fatal durante la ejecución de migraciones:', error);
    process.exit(1);
  } finally {
    await PostgresPool.close();
    await MongoDatabase.close();
    await CassandraDatabase.close().catch(() => {});
    process.exit(0);
  }
}

migrate();
