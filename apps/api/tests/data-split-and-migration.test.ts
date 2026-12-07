import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { PostgresPool } from '../src/infrastructure/database/postgres/PostgresPool.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';
import { MongoMemberMapper } from '../src/infrastructure/repositories/mongo/MongoMemberMapper.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoMemberMediaRepository } from '../src/infrastructure/repositories/mongo/MongoMemberMediaRepository.js';
import { PostgresUserRepository } from '../src/infrastructure/repositories/postgres/PostgresUserRepository.js';
import { PostgresSessionRepository } from '../src/infrastructure/repositories/postgres/PostgresSessionRepository.js';
import { PushSubscriptionRepository } from '../src/infrastructure/repositories/mongo/PushSubscriptionRepository.js';
import { MongoAffinityRepository } from '../src/infrastructure/repositories/mongo/MongoAffinityRepository.js';
import { CassandraChatRepository } from '../src/infrastructure/repositories/cassandra/CassandraChatRepository.js';
import { CassandraMessageMaintenanceRepository } from '../src/infrastructure/repositories/cassandra/CassandraMessageMaintenanceRepository.js';
import { ImgBBStorageAdapter } from '../src/infrastructure/adapters/ImgBBStorageAdapter.js';
import { CloudinaryStorageAdapter } from '../src/infrastructure/adapters/CloudinaryStorageAdapter.js';
import { SystemSettingsService } from '../src/services/admin/SystemSettingsService.js';
import { ProfileService } from '../src/services/users/ProfileService.js';
import { ProfileMediaService } from '../src/services/users/ProfileMediaService.js';
import { AccountLifecycleService } from '../src/services/users/AccountLifecycleService.js';
import { SettingsService } from '../src/services/users/SettingsService.js';
import { AdminUserService } from '../src/services/admin/AdminUserService.js';
import { UserSyncService } from '../src/services/users/UserSyncService.js';
import { PgToMongoMemberMigrator } from '../src/infrastructure/database/mongo/PgToMongoMemberMigrator.js';
import { PgToMongoChatMigrator } from '../src/infrastructure/database/mongo/PgToMongoChatMigrator.js';
import { MongoToPgInviteMigrator } from '../src/infrastructure/database/mongo/MongoToPgInviteMigrator.js';
import { BadRequestError } from '../src/errors/AppError.js';

describe('Hito 76: Critical PG vs Non-Critical MongoDB Data Split & Migration', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterAll(() => vi.restoreAllMocks());

  it('persists profile & ImgBB media metadata exclusively in MongoDB with 0 PG queries and strips secrets from domain', async () => {
    const pgQuery = vi.fn();
    vi.spyOn(PostgresPool, 'getInstance').mockReturnValue({ query: pgQuery } as any);
    vi.spyOn(SystemSettingsService, 'getSettings').mockResolvedValue({ disable_profile_editing: false } as any);
    vi.spyOn(CloudinaryStorageAdapter, 'isConfigured').mockReturnValue(false);
    vi.spyOn(ImgBBStorageAdapter, 'upload').mockResolvedValue({
      url: 'https://i.ibb.co/new-icon.png',
      delete_url: 'https://ibb.co/delete/secret-hash',
      imgbb_id: 'imgbb-secret-99',
    });
    vi.spyOn(ImgBBStorageAdapter, 'delete').mockResolvedValue();

    const setMediaSpy = vi.spyOn(MongoMemberMediaRepository, 'setMediaMetadata').mockResolvedValue();
    vi.spyOn(MongoMemberMediaRepository, 'getMediaMetadata').mockResolvedValue({
      icon: { url: 'https://i.ibb.co/old.png', delete_url: 'https://ibb.co/delete/old' },
      banner: null,
    });
    const upsertSpy = vi.spyOn(MongoMemberRepository, 'createOrUpdate').mockResolvedValue();
    vi.spyOn(UserSyncService, 'enqueueProfileSync').mockImplementation(() => {});
    vi.spyOn(MongoMemberRepository, 'findById')
      .mockResolvedValueOnce({
        id: 'u-split-1', username: 'splituser', name: 'Old', role: 'member', bio: null, location: null,
        link: null, icon_url: null, banner_url: null, created_at: '2026-01-01T00:00:00.000Z',
        follower_count: 0, followed_count: 0, publication_count: 0,
      })
      .mockResolvedValueOnce({
        id: 'u-split-1', username: 'splituser', name: 'New Display', role: 'member', bio: 'Bio', pronouns: 'elle',
        location: 'MVD', link: 'https://oomfy.online', icon_url: 'https://i.ibb.co/new-icon.png', banner_url: null,
        created_at: '2026-01-01T00:00:00.000Z', follower_count: 0, followed_count: 0, publication_count: 0,
      });

    const updated = await ProfileService.updateProfile(
      'u-split-1',
      { name: 'New Display', bio: 'Bio', pronouns: 'elle', location: 'MVD', icon_action: 'update', banner_action: 'none' },
      { icon: { buffer: Buffer.from('img') } as any }
    );

    expect(pgQuery).not.toHaveBeenCalled();
    expect(setMediaSpy).toHaveBeenCalledWith('u-split-1', 'icon', {
      url: 'https://i.ibb.co/new-icon.png',
      source: 'imgbb',
      cloudinary_public_id: null,
      delete_url: 'https://ibb.co/delete/secret-hash',
      imgbb_id: 'imgbb-secret-99',
    });
    expect(upsertSpy).toHaveBeenCalledWith(expect.objectContaining({ name: 'New Display', bio: 'Bio', pronouns: 'elle', location: 'MVD' }));
    expect(updated.icon_url).toBe('https://i.ibb.co/new-icon.png');

    const mapped = MongoMemberMapper.toDomain({
      _id: 'u-split-1',
      username: 'splituser',
      icon: { url: 'https://i.ibb.co/new-icon.png', delete_url: 'https://ibb.co/delete/secret-hash', imgbb_id: 'imgbb-secret-99' },
      banner: { url: 'https://i.ibb.co/b.png', delete_url: 'https://ibb.co/delete/banner-sec', imgbb_id: 'imgbb-b-2' },
    });
    expect(mapped).not.toHaveProperty('icon');
    expect(mapped).not.toHaveProperty('banner');
    expect(JSON.stringify(mapped)).not.toContain('secret-hash');
    expect(JSON.stringify(mapped)).not.toContain('imgbb-secret-99');

    vi.spyOn(MongoMemberRepository, 'getRawMediaUrls').mockResolvedValue({ icon_url: 'https://i.ibb.co/new-icon.png', banner_url: null });
    expect(await ProfileMediaService.getUserIcon('splituser')).toBe('https://i.ibb.co/new-icon.png');
    expect(pgQuery).not.toHaveBeenCalled();
  });

  it('combines ACID PG identity with MongoDB profile in exportMyData without leaking delete_url', async () => {
    vi.spyOn(PostgresPool, 'getInstance').mockReturnValue({
      query: vi.fn().mockResolvedValue({
        rows: [{ id: 'u-exp-1', username: 'alice', email: 'alice@oomfy.online', role: 'member', status: 'active', terms_accepted: true }],
      }),
    } as any);
    vi.spyOn(MongoMemberRepository, 'findRawById').mockResolvedValue({
      id: 'u-exp-1', username: 'alice', name: 'Alice Display', role: 'member', bio: 'Hello', pronouns: 'she/her',
      location: 'AR', link: 'https://alice.dev', icon_url: 'https://i.ibb.co/a.png', banner_url: null,
      badges: ['early_adopter'], pinned_publication_id: 'pub-1',
      created_at: '2026-01-01T00:00:00.000Z', follower_count: 1, followed_count: 2, publication_count: 3,
    });
    vi.spyOn(PostgresSessionRepository, 'listByUser').mockResolvedValue([]);
    vi.spyOn(PushSubscriptionRepository, 'getPreferences').mockResolvedValue({ preferences: {} } as any);
    vi.spyOn(MongoAffinityRepository, 'getAllTopics').mockResolvedValue([]);
    const emptyCursor = { toArray: async () => [] };
    vi.spyOn(MongoDatabase, 'getDb').mockReturnValue({ collection: () => ({ find: () => emptyCursor }) } as any);
    vi.spyOn(CassandraChatRepository, 'listUserChats').mockResolvedValue([]);
    vi.spyOn(CassandraMessageMaintenanceRepository, 'listBySender').mockResolvedValue([]);

    const exported = await AccountLifecycleService.exportMyData('u-exp-1');
    expect(exported.account.email).toBe('alice@oomfy.online');
    expect(exported.account.name).toBe('Alice Display');
    expect(exported.account.pronouns).toBe('she/her');
    expect(exported.account.badges).toEqual(['early_adopter']);
    expect(JSON.stringify(exported)).not.toContain('delete_url');
    expect(JSON.stringify(exported)).not.toContain('imgbb_id');
  });

  it('executes SettingsService.updateUsername in a SERIALIZABLE transaction and maps 23505 conflict', async () => {
    vi.spyOn(PostgresUserRepository, 'findById').mockResolvedValue({
      id: 'u-set-1', username: 'oldname', email: 's@oomfy.online', role: 'member', status: 'active', created_at: '2026-01-01',
    });
    vi.spyOn(SystemSettingsService, 'getSettings').mockResolvedValue({ disable_profile_editing: false } as any);
    const txSpy = vi.spyOn(PostgresPool, 'withTransaction').mockRejectedValue({ code: '23505' });

    await expect(SettingsService.updateUsername('u-set-1', 'taken_user')).rejects.toThrow(BadRequestError);
    expect(txSpy).toHaveBeenCalledWith(expect.any(Function), 'SERIALIZABLE');
  });

  it('updates badges in MongoDB only with zero PostgreSQL writes in AdminUserService.setUserBadges', async () => {
    const pgQuery = vi.fn();
    vi.spyOn(PostgresPool, 'getInstance').mockReturnValue({ query: pgQuery } as any);
    vi.spyOn(MongoMemberRepository, 'findRawById').mockResolvedValue({ id: 'u-b-1', username: 'badged' } as any);
    const updateOne = vi.fn().mockResolvedValue({ acknowledged: true });
    vi.spyOn(MongoDatabase, 'getDb').mockReturnValue({ collection: () => ({ updateOne }) } as any);
    vi.spyOn(UserSyncService, 'enqueueProfileSync').mockImplementation(() => {});

    const res = await AdminUserService.setUserBadges('u-b-1', ['beta_tester', 'beta_tester']);
    expect(res.badges).toEqual(['beta_tester']);
    expect(pgQuery).not.toHaveBeenCalled();
    expect(updateOne).toHaveBeenCalledTimes(1);
  });

  it('migrates PG member profiles/media to MongoDB and Mongo invite_codes to PG idempotently', async () => {
    const pgUserId = '019e6d84-f119-7088-8e10-5d287b359001';
    const inviteId = '019e6d84-f119-7088-8e10-5d287b359002';

    const membersUpdateOne = vi.fn().mockResolvedValue({ acknowledged: true });
    const migrationsUpdateOne = vi.fn().mockResolvedValue({ acknowledged: true });
    const inviteDrop = vi.fn().mockResolvedValue(true);

    vi.spyOn(PostgresPool, 'getInstance').mockReturnValue({
      query: vi.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('information_schema.columns')) {
          return { rows: [{ column_name: 'name' }, { column_name: 'bio' }, { column_name: 'badges' }] };
        }
        if (sql.includes('information_schema.tables')) {
          return { rows: [{ table_name: 'icon' }, { table_name: 'banner' }] };
        }
        if (sql.includes('FROM members m')) {
          return {
            rows: [{
              id: pgUserId, username: 'miguser', role: 'member', status: 'active', terms_accepted: true,
              name: 'Migrated Name', bio: 'Migrated Bio', pronouns: 'they/them', location: 'UY', link: 'https://uy.test',
              badges: ['early_adopter'], i_url: 'https://i.ibb.co/i.png', i_del: 'https://ibb.co/del/i', i_src: 'imgbb', i_img: 'img1',
            }],
          };
        }
        if (sql === 'SELECT id FROM members') return { rows: [{ id: pgUserId }] };
        return { rows: [] };
      }),
    } as any);

    vi.spyOn(MongoDatabase, 'getDb').mockReturnValue({
      listCollections: () => ({ toArray: async () => [{ name: 'invite_codes' }] }),
      collection: (name: string) => {
        if (name === 'members') return { findOne: vi.fn().mockResolvedValue(null), updateOne: membersUpdateOne };
        if (name === 'invite_codes') {
          return {
            find: () => ({ toArray: async () => [{ _id: inviteId, code: 'OOMFY-MIG1-2345', created_by_id: pgUserId, created_by_role: 'admin', is_admin_created: true }] }),
            drop: inviteDrop,
          };
        }
        return { updateOne: migrationsUpdateOne };
      },
    } as any);

    expect(await PgToMongoMemberMigrator.run()).toBe(1);
    const upsertSet = membersUpdateOne.mock.calls[0][1].$set;
    expect(upsertSet.name).toBe('Migrated Name');
    expect(upsertSet.icon).toEqual({ url: 'https://i.ibb.co/i.png', delete_url: 'https://ibb.co/del/i', source: 'imgbb', imgbb_id: 'img1' });
    expect(upsertSet).not.toHaveProperty('email');
    expect(upsertSet).not.toHaveProperty('password');

    expect(await MongoToPgInviteMigrator.run()).toBe(1);
    expect(inviteDrop).toHaveBeenCalledTimes(1);
  });

  it('migrates legacy PG chat, participant and message rows into MongoDB chats/messages idempotently', async () => {
    const chatId = '019e6d84-f119-7088-8e10-5d287b359010';
    const userA = '019e6d84-f119-7088-8e10-5d287b359011';
    const userB = '019e6d84-f119-7088-8e10-5d287b359012';
    const msgId = '019e6d84-f119-7088-8e10-5d287b359013';

    vi.spyOn(PostgresPool, 'getInstance').mockReturnValue({
      query: vi.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('information_schema.tables')) {
          return { rows: [{ table_name: 'chat' }, { table_name: 'participant' }, { table_name: 'message' }] };
        }
        if (sql.includes('FROM chat')) return { rows: [{ id: chatId, type: 'private', created_at: '2026-10-30T07:00:00Z' }] };
        if (sql.includes('FROM participant')) return { rows: [{ chat_id: chatId, user_id: userA, username: 'alice' }, { chat_id: chatId, user_id: userB, username: 'bob' }] };
        if (sql.includes('FROM message')) return { rows: [{ id: msgId, chat_id: chatId, sender_id: userA, content: 'hola legado', status: 'sent', created_at: '2026-10-30T07:01:00Z', username: 'alice' }] };
        return { rows: [] };
      }),
    } as any);

    const chatUpsert = vi.fn().mockResolvedValue({ acknowledged: true });
    const msgUpsert = vi.fn().mockResolvedValue({ acknowledged: true });
    vi.spyOn(MongoDatabase, 'getDb').mockReturnValue({
      collection: (name: string) => {
        if (name === 'members') return { find: () => ({ toArray: async () => [{ _id: userA, id: userA, username: 'alice', name: 'Alice Display', icon_url: 'https://i.ibb.co/a.png' }] }) };
        if (name === 'chats') return { updateOne: chatUpsert };
        if (name === 'messages') return { updateOne: msgUpsert };
        return { updateOne: vi.fn().mockResolvedValue({ acknowledged: true }) };
      },
    } as any);

    expect(await PgToMongoChatMigrator.run()).toBe(2);
    expect(msgUpsert.mock.calls[0][1].$setOnInsert.content).toBe('hola legado');
    expect(chatUpsert.mock.calls[0][1].$setOnInsert.participants).toHaveLength(2);
    expect(chatUpsert.mock.calls[0][1].$setOnInsert.last_message.id).toBe(msgId);
  });
});
