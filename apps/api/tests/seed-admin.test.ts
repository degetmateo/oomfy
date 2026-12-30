import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { PgExecutor } from '../src/infrastructure/database/postgres/PostgresPool.js';

const mockQuery = vi.fn();
const mockClient: PgExecutor = { query: mockQuery };

vi.mock('../src/config/Environment.js', () => ({
  Environment: { isProduction: vi.fn(() => false) },
}));
vi.mock('../src/infrastructure/adapters/PasswordHasher.js', () => ({
  PasswordHasher: { hash: vi.fn(async () => 'hashed_secret') },
}));
vi.mock('../src/infrastructure/database/mongo/MongoDatabase.js', () => ({
  MongoDatabase: { connect: vi.fn(async () => ({})), close: vi.fn(async () => {}) },
}));
vi.mock('../src/infrastructure/database/postgres/PostgresPool.js', () => ({
  PostgresPool: {
    withTransaction: vi.fn(async (fn: (client: PgExecutor) => Promise<unknown>) => fn(mockClient)),
    close: vi.fn(async () => {}),
  },
}));
vi.mock('../src/infrastructure/repositories/postgres/PostgresUserRepository.js', () => ({
  PostgresUserRepository: { create: vi.fn(async () => ({})) },
}));
vi.mock('../src/infrastructure/repositories/mongo/MongoMemberRepository.js', () => ({
  MongoMemberRepository: { createOrUpdate: vi.fn(async () => {}) },
}));

import { seedAdmin } from '../src/db/seed-admin.js';
import { Environment } from '../src/config/Environment.js';
import { PostgresUserRepository } from '../src/infrastructure/repositories/postgres/PostgresUserRepository.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { PostgresPool } from '../src/infrastructure/database/postgres/PostgresPool.js';
import { MongoDatabase } from '../src/infrastructure/database/mongo/MongoDatabase.js';

describe('seedAdmin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(Environment.isProduction).mockReturnValue(false);
  });

  it('creates a new admin in PG and Mongo without leaking email or password to Mongo', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const res = await seedAdmin({ username: 'LocalAdmin', email: 'ADMIN@oomfy.local', password: 'StrongPassword!1', name: 'Local Admin' });

    expect(res).toMatchObject({ username: 'localadmin', email: 'admin@oomfy.local', role: 'admin', action: 'created' });
    expect(MongoDatabase.connect).toHaveBeenCalledTimes(1);
    expect(PostgresPool.withTransaction).toHaveBeenCalledWith(expect.any(Function), 'SERIALIZABLE');
    expect(PostgresUserRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        id: res.id, username: 'localadmin', email: 'admin@oomfy.local', passwordHash: 'hashed_secret',
        role: 'admin', status: 'active', acceptedTerms: true,
      }),
      mockClient
    );
    const mongoPayload = vi.mocked(MongoMemberRepository.createOrUpdate).mock.calls[0]?.[0] as Record<string, unknown>;
    expect(mongoPayload).toMatchObject({
      id: res.id, username: 'localadmin', name: 'Local Admin', role: 'admin', status: 'active', terms_accepted: true,
    });
    expect(mongoPayload).not.toHaveProperty('email');
    expect(mongoPayload).not.toHaveProperty('password');
  });

  it('updates and promotes an existing user idempotently, renaming username to target', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 'existing-uuid', username: 'admin', email: 'admin@oomfy.local' }] })
      .mockResolvedValueOnce({ rowCount: 1 });

    const res = await seedAdmin({ username: 'oomfy_admin', email: 'admin@oomfy.local', password: 'NewPassword!1' });

    expect(res).toEqual({ id: 'existing-uuid', username: 'oomfy_admin', email: 'admin@oomfy.local', role: 'admin', action: 'updated' });
    expect(PostgresUserRepository.create).not.toHaveBeenCalled();
    expect(mockQuery).toHaveBeenCalledTimes(2);
    expect(mockQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('UPDATE members SET username = $1'),
      ['oomfy_admin', 'hashed_secret', 'existing-uuid']
    );
    expect(MongoMemberRepository.createOrUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'existing-uuid', username: 'oomfy_admin', role: 'admin', status: 'active', terms_accepted: true })
    );
  });

  it('refuses to run in production without allowProduction', async () => {
    vi.mocked(Environment.isProduction).mockReturnValue(true);
    await expect(seedAdmin({ allowProduction: false })).rejects.toThrow(/production/i);
    expect(MongoDatabase.connect).not.toHaveBeenCalled();
  });

  it('rejects reserved, invalid username or short password', async () => {
    await expect(seedAdmin({ username: 'admin', password: 'StrongPassword!1' })).rejects.toThrow(/reservado/i);
    await expect(seedAdmin({ username: 'ab', password: 'StrongPassword!1' })).rejects.toThrow(/username/i);
    await expect(seedAdmin({ username: 'valid_admin', password: '123' })).rejects.toThrow(/password/i);
    expect(MongoDatabase.connect).not.toHaveBeenCalled();
  });
});
