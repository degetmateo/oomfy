import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { PoolConfig } from 'pg';

const savedEnv = { ...process.env };
const capturedPoolConfigs: PoolConfig[] = [];
const capturedClientOpts: Array<Record<string, unknown>> = [];
const mockListTables = vi.fn().mockResolvedValue([]);
const mockListKeyspaces = vi.fn().mockResolvedValue<string[]>([]);
const mockCreateKeyspace = vi.fn().mockResolvedValue(undefined);
const mockAdmin = vi.fn(() => ({ listKeyspaces: mockListKeyspaces, createKeyspace: mockCreateKeyspace }));
const mockClientClose = vi.fn().mockResolvedValue(undefined);

vi.mock('pg', () => ({
  Pool: class MockPool {
    constructor(config: PoolConfig) {
      capturedPoolConfigs.push(config);
    }
    on = vi.fn();
    end = vi.fn().mockResolvedValue(undefined);
  },
}));

vi.mock('@datastax/astra-db-ts', () => ({
  DataAPIClient: class MockDataAPIClient {
    constructor(opts?: Record<string, unknown>) {
      capturedClientOpts.push(opts ?? {});
    }
    db = () => ({ listTables: mockListTables, admin: mockAdmin });
    close = mockClientClose;
  },
  FetchNative: class MockFetchNative {
    fetch = vi.fn();
    close = vi.fn().mockResolvedValue(undefined);
  },
}));

function resetEnv(overrides: Record<string, string | undefined> = {}): void {
  for (const key of Object.keys(process.env)) {
    if (!(key in savedEnv)) delete process.env[key];
  }
  Object.assign(process.env, savedEnv, {
    NODE_ENV: 'development',
    ENV: 'development',
    PRODUCTION: 'FALSE',
    PG_SSL: '',
    PG_DATABASE_CA: '',
    PG_DATABASE_URI: '',
    DATABASE_URL: '',
    CASSANDRA_ENDPOINT: '',
    CASSANDRA_TOKEN: '',
    CASSANDRA_KEYSPACE: 'default_keyspace',
    CASSANDRA_ENVIRONMENT: 'astra',
    ...overrides,
  });
}

describe('Docker DB configuration', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    capturedPoolConfigs.length = 0;
    capturedClientOpts.length = 0;
    mockListKeyspaces.mockResolvedValue([]);
  });

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key];
    }
    Object.assign(process.env, savedEnv);
  });

  it('disables PG SSL when PG_SSL=false for a remote URI', async () => {
    resetEnv({ PG_DATABASE_URI: 'postgresql://postgres:postgres@postgres:5432/oomfy', PG_SSL: 'false' });
    const { PostgresPool } = await import('../src/infrastructure/database/postgres/PostgresPool.js');
    PostgresPool.getInstance();
    expect(capturedPoolConfigs[0]?.ssl).toBeUndefined();
    await PostgresPool.close();
  });

  it('disables PG SSL when PG_DATABASE_URI includes sslmode=disable', async () => {
    resetEnv({ PG_DATABASE_URI: 'postgresql://postgres:postgres@postgres:5432/oomfy?sslmode=disable' });
    const { PostgresPool } = await import('../src/infrastructure/database/postgres/PostgresPool.js');
    PostgresPool.getInstance();
    expect(capturedPoolConfigs[0]?.ssl).toBeUndefined();
    await PostgresPool.close();
  });

  it('keeps PG SSL enabled for a remote URI when PG_SSL is not false', async () => {
    resetEnv({ PG_DATABASE_URI: 'postgresql://user:pass@remote.db:5432/oomfy' });
    const { PostgresPool } = await import('../src/infrastructure/database/postgres/PostgresPool.js');
    PostgresPool.getInstance();
    expect(capturedPoolConfigs[0]?.ssl).toEqual(expect.objectContaining({ rejectUnauthorized: expect.any(Boolean) }));
    await PostgresPool.close();
  });

  it('allows http Cassandra Data API in dev with dse env and creates missing keyspace', async () => {
    resetEnv({
      CASSANDRA_ENDPOINT: 'http://cassandra-data-api:8181',
      CASSANDRA_TOKEN: 'Cassandra:Y2Fzc2FuZHJh:Y2Fzc2FuZHJh',
      CASSANDRA_ENVIRONMENT: 'dse',
      CASSANDRA_KEYSPACE: 'default_keyspace',
    });
    const { CassandraDatabase } = await import('../src/infrastructure/database/cassandra/CassandraDatabase.js');
    await CassandraDatabase.connect();
    expect(capturedClientOpts[0]?.environment).toBe('dse');
    expect(mockAdmin).toHaveBeenCalledWith({ environment: 'dse' });
    expect(mockCreateKeyspace).toHaveBeenCalledWith('default_keyspace', {
      replication: { class: 'SimpleStrategy', replicationFactor: 1 },
    });
    expect(mockListTables).toHaveBeenCalledWith({ nameOnly: true });
    await CassandraDatabase.close();
  });

  it('skips createKeyspace when keyspace already exists and skips admin for astra', async () => {
    resetEnv({
      CASSANDRA_ENDPOINT: 'http://cassandra-data-api:8181',
      CASSANDRA_TOKEN: 'Cassandra:Y2Fzc2FuZHJh:Y2Fzc2FuZHJh',
      CASSANDRA_ENVIRONMENT: 'dse',
      CASSANDRA_KEYSPACE: 'default_keyspace',
    });
    mockListKeyspaces.mockResolvedValueOnce(['default_keyspace']);
    const dseMod = await import('../src/infrastructure/database/cassandra/CassandraDatabase.js');
    await dseMod.CassandraDatabase.connect();
    expect(mockCreateKeyspace).not.toHaveBeenCalled();
    await dseMod.CassandraDatabase.close();

    vi.resetModules();
    vi.clearAllMocks();
    resetEnv({
      CASSANDRA_ENDPOINT: 'https://example.astra.datastax.com',
      CASSANDRA_TOKEN: 'AstraCS:test',
      CASSANDRA_ENVIRONMENT: 'astra',
    });
    const astraMod = await import('../src/infrastructure/database/cassandra/CassandraDatabase.js');
    await astraMod.CassandraDatabase.connect();
    expect(mockAdmin).not.toHaveBeenCalled();
    await astraMod.CassandraDatabase.close();
  });

  it('rejects non-local http Cassandra endpoint in production', async () => {
    resetEnv({
      NODE_ENV: 'production',
      ENV: 'production',
      JWT_SECRET: 'a_very_secure_production_access_secret_value_123',
      JWT_REFRESH_SECRET: 'a_very_secure_production_refresh_secret_value_456',
      CASSANDRA_ENDPOINT: 'http://cassandra-data-api:8181',
      CASSANDRA_TOKEN: 'Cassandra:Y2Fzc2FuZHJh:Y2Fzc2FuZHJh',
      CASSANDRA_ENVIRONMENT: 'dse',
    });
    const { CassandraDatabase } = await import('../src/infrastructure/database/cassandra/CassandraDatabase.js');
    await expect(CassandraDatabase.connect()).rejects.toThrow(/HTTPS/i);
  });
});
