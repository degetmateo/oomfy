import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { v7 as uuidv7 } from 'uuid';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { CassandraDatabase } from '../src/infrastructure/database/cassandra/CassandraDatabase.js';
import { CassandraMigrationRunner } from '../src/infrastructure/database/cassandra/CassandraMigrationRunner.js';
import { CassandraMessageRepository } from '../src/infrastructure/repositories/cassandra/CassandraMessageRepository.js';
import { UserSyncService } from '../src/services/users/UserSyncService.js';
import { deleteMessageCascade } from './helpers/cassandraTestCleanup.js';

describe('UserSyncService (Cross-Collection Profile Synchronization)', () => {
  beforeAll(async () => {
    await Promise.all([MongoDatabase.connect(), CassandraDatabase.connect()]);
    await CassandraMigrationRunner.ensureTables();
  });

  afterAll(async () => {
    await CassandraDatabase.close();
    await MongoDatabase.close();
  });

  it('should synchronize author name and avatar across publications and Cassandra messages', async () => {
    const db = MongoDatabase.getDb();
    const testId = uuidv7();
    const testPubId = uuidv7();
    const testMsgId = uuidv7();
    const testChatId = uuidv7();

    await db.collection('publications').insertOne({
      _id: testPubId as any,
      id: testPubId,
      author: { id: testId, username: 'sync_test_user', name: 'Old Name', icon_url: 'https://old.com/a.png' },
      content: 'Testing user synchronization',
      created_at: new Date(),
    });

    await CassandraMessageRepository.insertMessage({
      id: testMsgId,
      chat_id: testChatId,
      sender_id: testId,
      sender: { id: testId, username: 'sync_test_user', name: 'Old Name', icon_url: 'https://old.com/a.png' },
      content: 'Old chat message',
      status: 'sent',
      created_at: new Date().toISOString(),
    }, []);

    try {
      await UserSyncService.syncProfile(testId, 'sync_test_user', {
        name: 'Updated Cool Name',
        icon_url: 'https://new.com/avatar.gif',
      });

      const updatedPub = await db.collection('publications').findOne({ _id: testPubId as any });
      expect(updatedPub?.author?.name).toBe('Updated Cool Name');
      expect(updatedPub?.author?.icon_url).toBe('https://new.com/avatar.gif');

      const updatedMsg = await CassandraMessageRepository.findById(testMsgId);
      expect(updatedMsg?.sender?.name).toBe('Updated Cool Name');
      expect(updatedMsg?.sender?.icon_url).toBe('https://new.com/avatar.gif');
    } finally {
      await db.collection('publications').deleteOne({ _id: testPubId as any });
      await deleteMessageCascade(testMsgId);
    }
  });

  it('should synchronize username across collections', async () => {
    const db = MongoDatabase.getDb();
    const testId = uuidv7();
    const testPubId = uuidv7();

    await db.collection('publications').insertOne({
      _id: testPubId as any,
      id: testPubId,
      author: { id: testId, username: 'old_username', name: 'Some User' },
      content: 'Testing username sync',
      created_at: new Date(),
    });

    try {
      await UserSyncService.syncUsername(testId, 'old_username', 'new_cool_username');
      const updated = await db.collection('publications').findOne({ _id: testPubId as any });
      expect(updated?.author?.username).toBe('new_cool_username');
    } finally {
      await db.collection('publications').deleteOne({ _id: testPubId as any });
    }
  });
});
