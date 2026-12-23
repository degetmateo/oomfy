import '../config/Environment.js';
import { MongoDatabase } from '../infrastructure/database/mongo/MongoDatabase.js';
import { CassandraDatabase } from '../infrastructure/database/cassandra/CassandraDatabase.js';
import { CassandraMigrationRunner } from '../infrastructure/database/cassandra/CassandraMigrationRunner.js';

async function migrateChatsToCassandra() {
  console.log('🚀 Iniciando migración de chats y mensajes MongoDB -> Cassandra (Astra DB)...');
  try {
    await MongoDatabase.connect();
    await CassandraDatabase.connect();
    const { migrated, reconciled, verified } = await CassandraMigrationRunner.run();
    console.log('🟩 Migración completada:', migrated);
    console.log('🟩 Reconciliación last_message:', reconciled);
    console.log('🟩 Verificación de paridad:', verified);
    if (!verified.matched) {
      throw new Error(`Discrepancia de paridad: chats ${verified.cassandraChats}/${verified.mongoChats}, mensajes ${verified.cassandraMessages}/${verified.mongoMessages}`);
    }
    console.log('✅ Paridad 100% verificada.');
  } catch (error) {
    console.error('❌ Error durante la migración a Cassandra:', error);
    process.exit(1);
  } finally {
    await CassandraDatabase.close().catch(() => {});
    await MongoDatabase.close().catch(() => {});
    process.exit(0);
  }
}

migrateChatsToCassandra();
