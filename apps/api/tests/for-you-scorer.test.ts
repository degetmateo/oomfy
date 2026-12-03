import { describe, it, expect } from 'vitest';
import { ForYouScorer } from '../src/services/timeline/ForYouScorer.js';
import { ForYouHardFilter } from '../src/services/timeline/ForYouHardFilter.js';
import { TimelineCursorCodec } from '../src/services/timeline/TimelineCursorCodec.js';

describe('ForYouScorer, HardFilter & TimelineCursorCodec', () => {
  it('ranks topic + author affinity higher than unaligned posts and applies time decay', () => {
    const anchorMs = Date.now();
    const recentAligned = {
      id: 'p1',
      pool: 'topics' as const,
      doc: {
        _id: 'p1',
        author: { id: 'a1' },
        type: 'default',
        created_at: new Date(anchorMs - 2 * 3_600_000),
        topics: [{ slug: 'gaming', confidence: 1.0 }],
        upvotes_count: 5,
        comments_count: 2,
        shares_count: 1,
      },
    };
    const oldUnaligned = {
      id: 'p2',
      pool: 'trending' as const,
      doc: {
        _id: 'p2',
        author: { id: 'a2' },
        type: 'default',
        created_at: new Date(anchorMs - 48 * 3_600_000),
        topics: [{ slug: 'retro', confidence: 1.0 }],
        upvotes_count: 20,
        comments_count: 0,
        shares_count: 0,
      },
    };

    const ranked = ForYouScorer.rank([oldUnaligned, recentAligned], {
      anchorMs,
      topicScores: new Map([['gaming', 5]]),
      authorScores: new Map([['a1', 3]]),
    });

    expect(ranked[0].id).toBe('p1');
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
  });

  it('hard-filters own posts, blocked authors, replies, and seen posts', () => {
    const candidates = [
      { id: 'own', pool: 'trending' as const, doc: { type: 'default', author: { id: 'u1' } } },
      { id: 'blocked', pool: 'trending' as const, doc: { type: 'default', author: { id: 'u2' } } },
      { id: 'reply', pool: 'trending' as const, doc: { type: 'reply', author: { id: 'u3' } } },
      { id: 'seen', pool: 'trending' as const, doc: { type: 'default', author: { id: 'u4' } } },
      { id: 'ok', pool: 'trending' as const, doc: { type: 'quote', author: { id: 'u5' } } },
    ];
    const res = ForYouHardFilter.filter(candidates, {
      userId: 'u1',
      blockedAuthorIds: new Set(['u2']),
      seenIds: new Set(['seen']),
    });
    expect(res.kept.map((c) => c.id)).toEqual(['ok']);
    expect(res.removedCount).toBe(4);
  });

  it('encodes/decodes cache & mongo cursors and rejects tampered cursors', () => {
    const cacheCur = TimelineCursorCodec.encodeCache(20);
    expect(TimelineCursorCodec.decode(cacheCur)).toEqual({ mode: 'cache', offset: 20 });

    const now = Date.now();
    const mongoCur = TimelineCursorCodec.encodeMongo(1.25, 'pub-99', now);
    expect(TimelineCursorCodec.decode(mongoCur)).toEqual({ mode: 'mongo', score: 1.25, id: 'pub-99', anchor_ts: now });

    expect(() => TimelineCursorCodec.decode('not-valid-json')).toThrow();
    const expiredCur = Buffer.from(
      JSON.stringify({ m: 'm', s: 1, i: 'p1', a: now - 10 * 24 * 3_600_000 })
    ).toString('base64url');
    expect(() => TimelineCursorCodec.decode(expiredCur)).toThrow();
  });
});
