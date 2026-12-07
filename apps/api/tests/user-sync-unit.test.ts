import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { UserSyncService } from '../src/services/users/UserSyncService.js';
import { BackgroundTaskDispatcher } from '../src/infrastructure/async/BackgroundTaskDispatcher.js';
import { CassandraChatMaintenanceRepository } from '../src/infrastructure/repositories/cassandra/CassandraChatMaintenanceRepository.js';
import { CassandraMessageMaintenanceRepository } from '../src/infrastructure/repositories/cassandra/CassandraMessageMaintenanceRepository.js';

describe('UserSyncService Unit Tests', () => {
  const updateManyPublications = vi.fn().mockResolvedValue({ acknowledged: true });
  const updateManyFollows = vi.fn().mockResolvedValue({ acknowledged: true });
  const updateManyNotifications = vi.fn().mockResolvedValue({ acknowledged: true });
  const updateManyReports = vi.fn().mockResolvedValue({ acknowledged: true });
  const updateManyEmotes = vi.fn().mockResolvedValue({ acknowledged: true });
  const updateManyPushSubs = vi.fn().mockResolvedValue({ acknowledged: true });

  const mockDb = {
    collection: vi.fn((colName: string) => {
      if (colName === 'publications') return { updateMany: updateManyPublications };
      if (colName === 'follows') return { updateMany: updateManyFollows };
      if (colName === 'notifications') return { updateMany: updateManyNotifications };
      if (colName === 'reports') return { updateMany: updateManyReports };
      if (colName === 'emotes') return { updateMany: updateManyEmotes };
      if (colName === 'push_subscriptions') return { updateMany: updateManyPushSubs };
      return { updateMany: vi.fn().mockResolvedValue({}) };
    }),
  };

  let syncChatsSpy: ReturnType<typeof vi.spyOn>;
  let syncMsgsSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(MongoDatabase, 'getDb').mockReturnValue(mockDb as any);
    syncChatsSpy = vi.spyOn(CassandraChatMaintenanceRepository, 'syncUserProfileInChats').mockResolvedValue(undefined);
    syncMsgsSpy = vi.spyOn(CassandraMessageMaintenanceRepository, 'syncSenderProfileInMessages').mockResolvedValue(undefined);
  });

  it('synchronizes profile name, icon and banner across publications, Cassandra chats/messages, follows and notifications', async () => {
    await UserSyncService.syncProfile('user-uuid-1', 'charlie', {
      name: 'Charlie New',
      icon_url: 'https://img.com/charlie.png',
      banner_url: 'https://img.com/banner.png',
    });

    expect(updateManyPublications).toHaveBeenCalledTimes(2);
    expect(updateManyPublications.mock.calls[0][1].$set['author.name']).toBe('Charlie New');
    expect(updateManyPublications.mock.calls[0][1].$set['author.icon_url']).toBe('https://img.com/charlie.png');
    expect(updateManyPublications.mock.calls[1][1].$set['target_publication.author.icon_url']).toBe('https://img.com/charlie.png');

    expect(syncChatsSpy).toHaveBeenCalledWith('user-uuid-1', 'charlie', {
      name: 'Charlie New',
      icon_url: 'https://img.com/charlie.png',
      role: undefined,
    });
    expect(syncMsgsSpy).toHaveBeenCalledWith('user-uuid-1', 'charlie', {
      name: 'Charlie New',
      icon_url: 'https://img.com/charlie.png',
      role: undefined,
    });
  });

  it('synchronizes user role across publications, Cassandra messages and notifications', async () => {
    await UserSyncService.syncRole('user-uuid-2', 'alice', 'admin');

    expect(updateManyPublications.mock.calls[0][1].$set['author.role']).toBe('admin');
    expect(updateManyPublications.mock.calls[1][1].$set['target_publication.author.role']).toBe('admin');
    expect(syncMsgsSpy).toHaveBeenCalledWith('user-uuid-2', 'alice', expect.objectContaining({ role: 'admin' }));
    expect(updateManyNotifications.mock.calls[0][1].$set['sender.role']).toBe('admin');
  });

  it('synchronizes username across all collections including Cassandra chats/messages, reports, emotes and push_subscriptions', async () => {
    await UserSyncService.syncUsername('user-uuid-3', 'old_name', 'new_name');

    expect(updateManyPublications.mock.calls[0][1].$set['author.username']).toBe('new_name');
    expect(syncChatsSpy).toHaveBeenCalledWith('user-uuid-3', 'old_name', { username: 'new_name' });
    expect(syncMsgsSpy).toHaveBeenCalledWith('user-uuid-3', 'old_name', { username: 'new_name' });
    expect(updateManyNotifications.mock.calls[0][1].$set['sender.username']).toBe('new_name');
    expect(updateManyReports).toHaveBeenCalledTimes(2);
    expect(updateManyEmotes).toHaveBeenCalledTimes(1);
    expect(updateManyPushSubs).toHaveBeenCalledTimes(1);
  });

  it('processes enqueued profile sync steps sequentially via BackgroundTaskDispatcher', async () => {
    UserSyncService.enqueueProfileSync('user-uuid-4', 'dave', { icon_url: 'https://img.com/dave-new.gif' });
    await BackgroundTaskDispatcher.waitForIdle();

    expect(syncMsgsSpy).toHaveBeenCalledWith('user-uuid-4', 'dave', expect.objectContaining({
      icon_url: 'https://img.com/dave-new.gif',
    }));
  });
});
