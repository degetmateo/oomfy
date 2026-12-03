import { ForYouCachePort, RankedEntry } from './ForYouCachePort.js';

export class NoopForYouCacheAdapter implements ForYouCachePort {
  public async getFeedSlice(): Promise<{ ids: string[]; total: number } | null> {
    return null;
  }

  public async saveFeed(_userId: string, _entries: RankedEntry[]): Promise<void> {}

  public async invalidateFeed(_userId: string): Promise<void> {}

  public async getSeenIds(): Promise<Set<string>> {
    return new Set();
  }

  public async markSeen(_userId: string, _postIds: string[]): Promise<void> {}

  public async getTrendingGlobal(): Promise<string[] | null> {
    return null;
  }

  public async saveTrendingGlobal(_entries: RankedEntry[]): Promise<void> {}

  public async getTrendingByTopics(): Promise<Map<string, string[]>> {
    return new Map();
  }

  public async saveTrendingTopic(_slug: string, _entries: RankedEntry[]): Promise<void> {}

  public async purgeUser(_userId: string): Promise<void> {}
}
