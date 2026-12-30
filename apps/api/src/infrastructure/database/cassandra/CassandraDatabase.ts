import { DataAPIClient, DataAPIEnvironment, Db } from '@datastax/astra-db-ts';
import { Environment } from '../../../config/Environment.js';
import { CassandraRetryFetcher } from './CassandraRetryFetcher.js';

export class CassandraDatabase {
  private static client: DataAPIClient | null = null;
  private static db: Db | null = null;

  public static isConfigured(): boolean {
    return Boolean(Environment.CASSANDRA_ENDPOINT && Environment.CASSANDRA_TOKEN);
  }

  private static assertConfig(): URL {
    if (!this.isConfigured()) {
      throw new Error('Cassandra (Astra DB) no está configurado. Define CASSANDRA_ENDPOINT y CASSANDRA_TOKEN.');
    }
    const parsed = new URL(Environment.CASSANDRA_ENDPOINT);
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    const allowHttpNonAstra = !Environment.isProduction() && Environment.CASSANDRA_ENVIRONMENT !== 'astra';
    if (parsed.protocol !== 'https:' && !isLocal && !allowHttpNonAstra) {
      throw new Error('CASSANDRA_ENDPOINT debe usar protocolo HTTPS.');
    }
    return parsed;
  }

  private static initClient(): Db {
    const endpointUrl = this.assertConfig();
    if (!this.client || !this.db) {
      const environment: DataAPIEnvironment = Environment.CASSANDRA_ENVIRONMENT;
      this.client = new DataAPIClient({
        environment,
        httpOptions: {
          client: 'custom',
          fetcher: new CassandraRetryFetcher(),
        },
        timeoutDefaults: {
          requestTimeoutMs: 15_000,
          generalMethodTimeoutMs: 30_000,
          tableAdminTimeoutMs: 60_000,
        },
      });
      this.db = this.client.db(endpointUrl.origin, {
        token: Environment.CASSANDRA_TOKEN,
        keyspace: Environment.CASSANDRA_KEYSPACE,
      });
    }
    return this.db;
  }

  public static async connect(): Promise<Db> {
    const hadDb = Boolean(this.db);
    const db = this.initClient();
    if (!hadDb) {
      const env = Environment.CASSANDRA_ENVIRONMENT;
      if (env !== 'astra') {
        const admin = db.admin({ environment: env });
        const keyspaces = await admin.listKeyspaces();
        if (!keyspaces.includes(Environment.CASSANDRA_KEYSPACE)) {
          await admin.createKeyspace(Environment.CASSANDRA_KEYSPACE, {
            replication: { class: 'SimpleStrategy', replicationFactor: 1 },
          });
        }
      }
      await db.listTables({ nameOnly: true });
      const host = new URL(Environment.CASSANDRA_ENDPOINT).host;
      console.log(`🟩 Conectado a Cassandra (Astra DB): [${Environment.CASSANDRA_KEYSPACE}] @ ${host}`);
    }
    return db;
  }

  public static getDb(): Db {
    if (!this.db) {
      return this.initClient();
    }
    return this.db;
  }

  public static async close(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this.client = null;
      this.db = null;
    }
  }
}
