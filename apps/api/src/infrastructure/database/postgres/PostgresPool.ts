import { Pool, PoolConfig, QueryResult, QueryResultRow } from 'pg';
import { Environment } from '../../../config/Environment.js';

export type PgIsolationLevel = 'READ COMMITTED' | 'SERIALIZABLE';

export interface PgExecutor {
  query<R extends QueryResultRow = any>(text: string, params?: any[]): Promise<QueryResult<R>>;
}

function resolveCaCert(raw?: string): string | undefined {
  const clean = raw?.trim();
  if (!clean) return undefined;
  return clean.includes('BEGIN CERTIFICATE')
    ? clean.replace(/\\n/g, '\n')
    : Buffer.from(clean, 'base64').toString('utf8');
}

function resolveSslConfig(ca?: string): PoolConfig['ssl'] {
  if (
    Environment.PG_SSL === false ||
    process.env.PG_SSL?.trim().toLowerCase() === 'false' ||
    Environment.PG_URI?.toLowerCase().includes('sslmode=disable')
  ) {
    return undefined;
  }
  const isRemote = Boolean(Environment.PG_URI) || (Environment.PG_HOST !== 'localhost' && Environment.PG_HOST !== '127.0.0.1');
  if (!isRemote) return undefined;
  const rejectUnauthorized = process.env.PG_SSL_REJECT_UNAUTHORIZED === 'true' || (Boolean(ca) && process.env.PG_SSL_REJECT_UNAUTHORIZED !== 'false');
  return { rejectUnauthorized, ca };
}

export class PostgresPool {
  private static instance: Pool | null = null;

  public static getInstance(): Pool {
    if (!this.instance) {
      const ca = resolveCaCert(Environment.PG_CA);
      const ssl = resolveSslConfig(ca);

      const config: PoolConfig = Environment.PG_URI
        ? {
            connectionString: Environment.PG_URI,
            ssl,
          }
        : {
            host: Environment.PG_HOST,
            port: Environment.PG_PORT,
            database: Environment.PG_DATABASE,
            user: Environment.PG_USER,
            password: Environment.PG_PASSWORD,
            ssl,
            max: 20,
            idleTimeoutMillis: 30000,
          };

      this.instance = new Pool(config);
      this.instance.on('error', (err) => {
        console.error('🟥 Error inesperado en el pool de PostgreSQL:', err);
      });
    }
    return this.instance;
  }

  public static async withTransaction<T>(
    fn: (client: PgExecutor) => Promise<T>,
    isolation: PgIsolationLevel = 'READ COMMITTED'
  ): Promise<T> {
    const pool = this.getInstance();
    if (typeof (pool as any).connect !== 'function') {
      return fn(pool);
    }

    const client = await pool.connect();
    try {
      await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  public static async close(): Promise<void> {
    if (this.instance) {
      await this.instance.end();
      this.instance = null;
    }
  }
}
