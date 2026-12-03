import { describe, it, expect } from 'vitest';
import {
  LIMITS,
  RecordTimelineViewsSchema,
  TimelineQuerySchema,
  UpdateTopicInterestsSchema,
} from '../src/index.js';

describe('Topic & Timeline Schemas', () => {
  it('accepts 3 to 5 unique valid topic slugs and normalizes case', () => {
    const res = UpdateTopicInterestsSchema.safeParse({
      topic_slugs: ['Gaming', 'ARTE-DIGITAL', 'musica'],
    });
    expect(res.success).toBe(true);
    if (res.success && !res.data.skip) {
      expect(res.data.topic_slugs).toEqual(['gaming', 'arte-digital', 'musica']);
    }

    const five = UpdateTopicInterestsSchema.safeParse({
      topic_slugs: ['gaming', 'anime', 'retro', 'musica', 'tecnologia'],
    });
    expect(five.success).toBe(true);
  });

  it('accepts skip=true for onboarding dismissal', () => {
    const res = UpdateTopicInterestsSchema.safeParse({ skip: true });
    expect(res.success).toBe(true);
  });

  it('rejects <3, >5, duplicate, or invalid topic slugs', () => {
    expect(UpdateTopicInterestsSchema.safeParse({ topic_slugs: ['gaming', 'anime'] }).success).toBe(false);
    expect(
      UpdateTopicInterestsSchema.safeParse({
        topic_slugs: ['gaming', 'anime', 'retro', 'musica', 'tecnologia', 'humor'],
      }).success
    ).toBe(false);
    expect(
      UpdateTopicInterestsSchema.safeParse({
        topic_slugs: ['gaming', 'gaming', 'retro'],
      }).success
    ).toBe(false);
    expect(
      UpdateTopicInterestsSchema.safeParse({
        topic_slugs: ['gaming', 'bad slug!', 'retro'],
      }).success
    ).toBe(false);
  });

  it('validates TimelineQuerySchema defaults and cursor boundaries', () => {
    const def = TimelineQuerySchema.safeParse({});
    expect(def.success).toBe(true);
    if (def.success) {
      expect(def.data.limit).toBe(LIMITS.PAGINATION_LIMIT_DEFAULT);
    }

    expect(
      TimelineQuerySchema.safeParse({ cursor: 'x'.repeat(LIMITS.TIMELINE_CURSOR_MAX + 1) }).success
    ).toBe(false);
    expect(TimelineQuerySchema.safeParse({ limit: LIMITS.PAGINATION_LIMIT_MAX + 1 }).success).toBe(false);
  });

  it('validates RecordTimelineViewsSchema batch size and dwell range', () => {
    expect(
      RecordTimelineViewsSchema.safeParse({
        items: [{ publication_id: 'pub-1', dwell_ms: 3500 }],
      }).success
    ).toBe(true);
    expect(RecordTimelineViewsSchema.safeParse({ items: [] }).success).toBe(false);
    expect(
      RecordTimelineViewsSchema.safeParse({
        items: [{ publication_id: 'pub-1', dwell_ms: -1 }],
      }).success
    ).toBe(false);
    expect(
      RecordTimelineViewsSchema.safeParse({
        items: Array.from({ length: LIMITS.TIMELINE_VIEWS_BATCH_MAX + 1 }, (_, i) => ({
          publication_id: `pub-${i}`,
          dwell_ms: 1000,
        })),
      }).success
    ).toBe(false);
  });
});
