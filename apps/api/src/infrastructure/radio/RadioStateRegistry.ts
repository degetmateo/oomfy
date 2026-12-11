import { UpstashRedisFactory } from '../cache/UpstashRedisFactory.js';
import { InMemoryRadioStateAdapter } from './InMemoryRadioStateAdapter.js';
import { RadioStatePort } from './RadioStatePort.js';
import { UpstashRadioStateAdapter } from './UpstashRadioStateAdapter.js';

export class RadioStateRegistry {
  private static instance: RadioStatePort | null = null;

  public static get(): RadioStatePort {
    if (!this.instance) {
      if (UpstashRedisFactory.isConfigured()) {
        const clients = UpstashRedisFactory.createClients();
        if (clients) {
          this.instance = new UpstashRadioStateAdapter(clients.readClient, clients.writeClient);
          return this.instance;
        }
      }
      this.instance = new InMemoryRadioStateAdapter();
    }
    return this.instance;
  }

  public static setAdapter(adapter: RadioStatePort | null): void {
    this.instance = adapter;
  }
}
