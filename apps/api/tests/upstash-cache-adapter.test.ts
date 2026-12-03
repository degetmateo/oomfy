import { describe, it, expect, vi } from 'vitest';
import { UpstashForYouCacheAdapter } from '../src/infrastructure/cache/UpstashForYouCacheAdapter.js';

function createMockPipeline(execResult: any[] = []) {
  const calls: Array<{ cmd: string; args: any[] }> = [];
  const pipe: any = {
    calls,
    del: (...args: any[]) => { calls.push({ cmd: 'del', args }); return pipe; },
    zadd: (...args: any[]) => { calls.push({ cmd: 'zadd', args }); return pipe; },
    expire: (...args: any[]) => { calls.push({ cmd: 'expire', args }); return pipe; },
    zrange: (...args: any[]) => { calls.push({ cmd: 'zrange', args }); return pipe; },
    zcard: (...args: any[]) => { calls.push({ cmd: 'zcard', args }); return pipe; },
    zremrangebyrank: (...args: any[]) => { calls.push({ cmd: 'zremrangebyrank', args }); return pipe; },
    exec: vi.fn().mockResolvedValue(execResult),
  };
  return pipe;
}

describe('UpstashForYouCacheAdapter', () => {
  it('uses readClient for getFeedSlice/getSeenIds and writeClient for saveFeed/markSeen with caps and TTLs', async () => {
    const readPipe = createMockPipeline([['p1', 'p2'], 25]);
    const writePipe = createMockPipeline([]);
    const readClient: any = {
      pipeline: vi.fn(() => readPipe),
      zmscore: vi.fn().mockResolvedValue([1234, null]),
      zrange: vi.fn().mockResolvedValue(['g1', 'g2']),
    };
    const writeClient: any = {
      pipeline: vi.fn(() => writePipe),
      del: vi.fn().mockResolvedValue(1),
    };

    const adapter = new UpstashForYouCacheAdapter(readClient, writeClient);

    const slice = await adapter.getFeedSlice('u1', 0, 2);
    expect(slice).toEqual({ ids: ['p1', 'p2'], total: 25 });
    expect(readClient.pipeline).toHaveBeenCalledTimes(1);
    expect(writeClient.pipeline).not.toHaveBeenCalled();

    const seen = await adapter.getSeenIds('u1', ['p1', 'p2']);
    expect(seen).toEqual(new Set(['p1']));
    expect(readClient.zmscore).toHaveBeenCalledWith('seen:u1', ['p1', 'p2']);

    const entries = Array.from({ length: 250 }, (_, i) => ({ id: `id-${i}`, score: 250 - i }));
    await adapter.saveFeed('u1', entries);
    const zaddCall = writePipe.calls.find((c) => c.cmd === 'zadd');
    const expireCall = writePipe.calls.find((c) => c.cmd === 'expire');
    expect(zaddCall?.args[0]).toBe('fy_feed:u1');
    expect(zaddCall?.args.length).toBe(201); // key + 200 capped score/member entries
    expect(expireCall?.args).toEqual(['fy_feed:u1', 720]);

    const seenPipe = createMockPipeline([]);
    writeClient.pipeline.mockReturnValueOnce(seenPipe);
    await adapter.markSeen('u1', ['p1', 'p2', 'p1']);
    expect(seenPipe.calls.find((c) => c.cmd === 'zremrangebyrank')?.args).toEqual(['seen:u1', 0, -2001]);
    expect(seenPipe.calls.find((c) => c.cmd === 'expire')?.args).toEqual(['seen:u1', 604_800]);
  });

  it('fails open when Redis throws or rejects', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const brokenRead: any = {
      pipeline: vi.fn(() => ({ zrange: vi.fn().mockReturnThis(), zcard: vi.fn().mockReturnThis(), exec: vi.fn().mockRejectedValue(new Error('network down')) })),
      zmscore: vi.fn().mockRejectedValue(new Error('network down')),
      zrange: vi.fn().mockRejectedValue(new Error('network down')),
    };
    const brokenWrite: any = {
      pipeline: vi.fn(() => ({ del: vi.fn().mockReturnThis(), zadd: vi.fn().mockReturnThis(), expire: vi.fn().mockReturnThis(), zremrangebyrank: vi.fn().mockReturnThis(), exec: vi.fn().mockRejectedValue(new Error('quota exceeded')) })),
      del: vi.fn().mockRejectedValue(new Error('quota exceeded')),
    };

    const adapter = new UpstashForYouCacheAdapter(brokenRead, brokenWrite);
    await expect(adapter.getFeedSlice('u1', 0, 20)).resolves.toBeNull();
    await expect(adapter.getSeenIds('u1', ['p1'])).resolves.toEqual(new Set());
    await expect(adapter.getTrendingGlobal(10)).resolves.toBeNull();
    await expect(adapter.markSeen('u1', ['p1'])).resolves.toBeUndefined();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
