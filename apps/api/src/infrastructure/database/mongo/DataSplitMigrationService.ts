import { PgToMongoMemberMigrator } from './PgToMongoMemberMigrator.js';
import { PgToMongoChatMigrator } from './PgToMongoChatMigrator.js';
import { MongoToPgInviteMigrator } from './MongoToPgInviteMigrator.js';

export class DataSplitMigrationService {
  public static async run(): Promise<void> {
    const membersSynced = await PgToMongoMemberMigrator.run();
    if (membersSynced > 0) {
      console.log(`🟩 Migrados ${membersSynced} perfiles de miembros PostgreSQL -> MongoDB.`);
    }

    const chatsMigrated = await PgToMongoChatMigrator.run();
    if (chatsMigrated > 0) {
      console.log(`🟩 Migrados ${chatsMigrated} registros de chats/mensajes heredados PostgreSQL -> MongoDB.`);
    }

    const invitesMigrated = await MongoToPgInviteMigrator.run();
    if (invitesMigrated > 0) {
      console.log(`🟩 Migrados ${invitesMigrated} códigos de invitación MongoDB -> PostgreSQL.`);
    }
  }
}
