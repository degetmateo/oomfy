export interface RankedEntry {
  id: string;
  score: number;
}

export interface ForYouCachePort {
  getFeedSlice(userId: string, offset: number, limit: number): Promise<{ ids: string[]; total: number } | null>;
  saveFeed(userId: string, entries: RankedEntry[]): Promise<void>;
  invalidateFeed(userId: string): Promise<void>;
  getSeenIds(userId: string, candidateIds: string[]): Promise<Set<string>>;
  markSeen(userId: string, postIds: string[]): Promise<void>;
  getTrendingGlobal(limit: number): Promise<string[] | null>;
  saveTrendingGlobal(entries: RankedEntry[]): Promise<void>;
  getTrendingByTopics(slugs: string[], perTopicLimit: number): Promise<Map<string, string[]>>;
  saveTrendingTopic(slug: string, entries: RankedEntry[]): Promise<void>;
  purgeUser(userId: string): Promise<void>;
}
