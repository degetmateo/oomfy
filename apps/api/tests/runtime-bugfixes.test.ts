import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Fetcher, FetcherRequestInfo, FetcherResponseInfo } from '@datastax/astra-db-ts';
import { v7 as uuidv7 } from 'uuid';
import { MongoIdHelper } from '../src/infrastructure/repositories/mongo/MongoIdHelper.js';

const capturedPipelines: Array<{ collection: string; pipeline: unknown[] }> = [];
const viewerId = uuidv7();
const candId = uuidv7();
const topicId = uuidv7();

vi.mock('../src/infrastructure/database/mongo/MongoDatabase.js', () => ({
  MongoDatabase: {
    getDb: () => ({
      collection: (name: string) => ({
        aggregate: (pipeline: unknown[]) => {
          capturedPipelines.push({ collection: name, pipeline });
          if (name === 'publications') {
            return {
              toArray: async () => [
                { _id: MongoIdHelper.toMongoId(candId), posts: 2, engagement: 7 },
                { _id: candId, posts: 1, engagement: 3 },
              ],
            };
          }
          return {
            toArray: async () => [{ _id: MongoIdHelper.toMongoId(candId), shared: 2 }],
          };
        },
        find: () => ({
          sort: () => ({
            limit: () => ({
              toArray: async () => [{ topic_id: MongoIdHelper.toMongoId(topicId) }],
            }),
          }),
        }),
      }),
    }),
  },
}));

import { CassandraRetryFetcher } from '../src/infrastructure/database/cassandra/CassandraRetryFetcher.js';
import { MongoSuggestionSignalsRepository } from '../src/infrastructure/repositories/mongo/MongoSuggestionSignalsRepository.js';

const reqInfo: FetcherRequestInfo = {
  url: 'http://cassandra-data-api:8181/v1/default_keyspace/user_chats',
  method: 'POST',
  headers: {},
  forceHttp1: false,
  extraLogInfo: {},
};

function makeResp(status: number, body: string): FetcherResponseInfo {
  return { url: reqInfo.url, status, statusText: status === 200 ? 'OK' : 'ERR', headers: {}, body, extraLogInfo: {} };
}

describe('Runtime bugfixes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedPipelines.length = 0;
  });

  it('CassandraRetryFetcher retries SchemaObjectTypeMismatchException and returns success', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(makeResp(200, '{"errors":[{"message":"SchemaObjectTypeMismatchException: Expected Collection but got Table"}]}'))
      .mockResolvedValueOnce(makeResp(200, '{"data":{"documents":[]}}'));
    const inner: Fetcher = { fetch: fetchMock, close: vi.fn().mockResolvedValue(undefined) };
    const fetcher = new CassandraRetryFetcher(inner);

    const res = await fetcher.fetch(reqInfo);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.body).toBe('{"data":{"documents":[]}}');
    await fetcher.close();
    expect(inner.close).toHaveBeenCalledTimes(1);
  });

  it('CassandraRetryFetcher stops after max retries and skips unrelated errors', async () => {
    const persistentMock = vi.fn().mockResolvedValue(makeResp(200, 'SchemaObjectTypeMismatchException'));
    const fetcher1 = new CassandraRetryFetcher({ fetch: persistentMock, close: vi.fn().mockResolvedValue(undefined) });
    await fetcher1.fetch(reqInfo);
    expect(persistentMock).toHaveBeenCalledTimes(3);

    const unrelatedMock = vi.fn().mockResolvedValue(makeResp(500, '{"error":"Internal failure"}'));
    const fetcher2 = new CassandraRetryFetcher({ fetch: unrelatedMock, close: vi.fn().mockResolvedValue(undefined) });
    const res = await fetcher2.fetch(reqInfo);
    expect(unrelatedMock).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(500);
  });

  it('MongoSuggestionSignalsRepository avoids $toString/$convert and merges BSON UUID keys', async () => {
    const result = await MongoSuggestionSignalsRepository.getCandidateActivityAndTopics(viewerId, [candId], Date.now());
    expect(capturedPipelines.length).toBe(2);
    for (const entry of capturedPipelines) {
      const json = JSON.stringify(entry.pipeline);
      expect(json).not.toContain('$toString');
      expect(json).not.toContain('$convert');
    }
    expect(result.recentPosts.get(candId)).toBe(3);
    expect(result.recentEngagement.get(candId)).toBe(10);
    expect(result.sharedTopics.get(candId)).toBe(2);
  });
});
