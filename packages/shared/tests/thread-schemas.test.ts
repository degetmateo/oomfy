import { describe, it, expect } from 'vitest';
import {
  CreateThreadSchema,
  CreateThreadFormSchema,
  CreateThreadAdminFormSchema,
  LIMITS,
} from '../src/index.js';

describe('Thread Schemas Validation', () => {
  it('validates a valid JSON thread with 2 posts', () => {
    const res = CreateThreadSchema.safeParse({
      posts: [{ content: 'Post 1' }, { content: 'Post 2' }],
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.type).toBe('default');
      expect(res.data.posts).toHaveLength(2);
    }
  });

  it('rejects fewer than 2 posts and more than 25 posts', () => {
    expect(CreateThreadSchema.safeParse({ posts: [{ content: 'Solo uno' }] }).success).toBe(false);
    const tooMany = Array.from({ length: LIMITS.THREAD_POSTS_MAX + 1 }, (_, i) => ({ content: `P${i}` }));
    expect(CreateThreadSchema.safeParse({ posts: tooMany }).success).toBe(false);
  });

  it('parses stringified multipart posts, tenor GIFs, warnings, and poll', () => {
    const payload = {
      type: 'quote',
      target_id: '019e6d84-f119-7088-8e10-5d287b399001',
      posts: JSON.stringify([
        {
          content: 'Primer post con encuesta',
          image_warnings: ['spoiler'],
          poll: { options: ['Sí', 'No'], duration_minutes: 60 },
        },
        {
          content: 'Segundo post con GIF',
          tenor: [{ src: 'https://media.tenor.com/demo.gif', index: 0, warning: 'sensitive' }],
        },
      ]),
    };
    const res = CreateThreadFormSchema.safeParse(payload);
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.posts[0].poll?.options).toEqual(['Sí', 'No']);
      expect(res.data.posts[1].tenor[0].warning).toBe('sensitive');
    }
  });

  it('enforces 1024 char limit for standard users and unlimited for admins', () => {
    const overLimit = JSON.stringify([
      { content: 'a'.repeat(LIMITS.POST_CONTENT_MAX + 1) },
      { content: 'Segundo post' },
    ]);
    expect(CreateThreadFormSchema.safeParse({ posts: overLimit }).success).toBe(false);
    expect(CreateThreadAdminFormSchema.safeParse({ posts: overLimit }).success).toBe(true);
  });

  it('rejects invalid JSON string for posts in form schema', () => {
    const res = CreateThreadFormSchema.safeParse({ posts: '{not-valid-json' });
    expect(res.success).toBe(false);
  });
});
