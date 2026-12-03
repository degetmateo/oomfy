import { Redis } from '@upstash/redis';
import { Environment } from '../../config/Environment.js';

export interface RedisClients {
  readClient: Redis;
  writeClient: Redis;
}

export class UpstashRedisFactory {
  public static isConfigured(): boolean {
    if (process.env.VITEST === 'true') return false;
    return Boolean(Environment.REDIS_ENDPOINT && Environment.REDIS_TOKEN);
  }

  public static createClients(
    endpoint = Environment.REDIS_ENDPOINT,
    writeToken = Environment.REDIS_TOKEN,
    readToken = Environment.REDIS_READONLY_TOKEN || Environment.REDIS_TOKEN
  ): RedisClients | null {
    if (!endpoint || !writeToken) return null;
    const common = {
      automaticDeserialization: false as const,
      retry: false as const,
      signal: () => AbortSignal.timeout(1500),
    };
    return {
      readClient: new Redis({ url: endpoint, token: readToken || writeToken, ...common }),
      writeClient: new Redis({ url: endpoint, token: writeToken, ...common }),
    };
  }
}
