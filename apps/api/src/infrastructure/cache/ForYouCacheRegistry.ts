import { ForYouCachePort } from './ForYouCachePort.js';
import { NoopForYouCacheAdapter } from './NoopForYouCacheAdapter.js';
import { UpstashForYouCacheAdapter } from './UpstashForYouCacheAdapter.js';
import { UpstashRedisFactory } from './UpstashRedisFactory.js';

export class ForYouCacheRegistry {
  private static instance: ForYouCachePort | null = null;

  public static get(): ForYouCachePort {
    if (!this.instance) {
      if (UpstashRedisFactory.isConfigured()) {
        const clients = UpstashRedisFactory.createClients();
        if (clients) {
          this.instance = new UpstashForYouCacheAdapter(clients.readClient, clients.writeClient);
          return this.instance;
        }
      }
      this.instance = new NoopForYouCacheAdapter();
    }
    return this.instance;
  }

  public static setAdapter(adapter: ForYouCachePort | null): void {
    this.instance = adapter;
  }
}
