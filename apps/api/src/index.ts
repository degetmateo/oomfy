import { Server } from './Server.js';
import { MongoDatabase } from './infrastructure/database/mongo/MongoDatabase.js';
import { MongoMigrationRunner } from './infrastructure/database/mongo/MongoMigrationRunner.js';
import { ForYouMigrationService } from './infrastructure/database/mongo/ForYouMigrationService.js';
import { PostgresPool } from './infrastructure/database/postgres/PostgresPool.js';
import { MediaMigrationWorker } from './services/media/MediaMigrationWorker.js';

async function bootstrap() {
  try {
    console.log('🟨 Conectando a servicios de almacenamiento...');
    await MongoDatabase.connect();
    await MongoMigrationRunner.ensureIndexes();
    await ForYouMigrationService.ensureDefaultTopics(MongoDatabase.getDb());
    await PostgresPool.getInstance().query('SELECT 1');
    console.log('🟩 Conectado a PostgreSQL.');

    const server = new Server();
    await server.start();
    MediaMigrationWorker.start();

    const shutdown = () => {
      MediaMigrationWorker.stop();
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (error) {
    console.error('🟥 Error durante el arranque del servidor:', error);
    process.exit(1);
  }
}

bootstrap();

