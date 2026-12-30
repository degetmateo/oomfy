import { Fetcher, FetcherRequestInfo, FetcherResponseInfo, FetchNative } from '@datastax/astra-db-ts';

const SCHEMA_MISMATCH_MARKER = 'SchemaObjectTypeMismatchException';
const MAX_RETRIES = 2;
const BASE_DELAY_MS = 50;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class CassandraRetryFetcher implements Fetcher {
  private readonly inner: Fetcher;

  constructor(inner: Fetcher = new FetchNative()) {
    this.inner = inner;
  }

  public async fetch(info: FetcherRequestInfo): Promise<FetcherResponseInfo> {
    let response = await this.inner.fetch(info);
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      if (typeof response.body !== 'string' || !response.body.includes(SCHEMA_MISMATCH_MARKER)) {
        return response;
      }
      await sleep(BASE_DELAY_MS * attempt);
      response = await this.inner.fetch(info);
    }
    return response;
  }

  public async close(): Promise<void> {
    await this.inner.close?.();
  }
}
