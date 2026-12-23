import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { Notification, Publication } from '@oomfy/shared';
import { Server } from '../src/Server.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';
import { MongoNotificationRepository } from '../src/infrastructure/repositories/mongo/MongoNotificationRepository.js';
import { MongoPublicationRepository } from '../src/infrastructure/repositories/mongo/MongoPublicationRepository.js';
import { ShadowbanVisibilityService } from '../src/services/security/ShadowbanVisibilityService.js';

describe('Notifications subview filters (quotes & mentions)', () => {
  const server = new Server(5029);
  const viewerId = '019e6d84-f119-7088-8e10-5d287b358101';
  const viewerUsername = 'notif_me';
  const viewerAuthor = {
    id: viewerId,
    username: viewerUsername,
    name: 'Notif Me',
    role: 'member' as const,
    icon_url: null,
    banner_url: null,
  };
  const sender = {
    id: '019e6d84-f119-7088-8e10-5d287b358202',
    username: 'sender_a',
    name: 'Sender A',
    role: 'member' as const,
    icon_url: null,
    banner_url: null,
  };
  const token = TokenService.generateAccessToken({
    id: viewerId,
    username: viewerUsername,
    email: 'notif_me@test.com',
    role: 'member',
  });

  function makePub(overrides: Partial<Publication> & { id: string }): Publication {
    return {
      author: sender,
      type: 'default',
      content: 'Hola mundo',
      created_at: new Date().toISOString(),
      parent_publication_id: null,
      root_publication_id: null,
      images: [],
      embeds: [],
      upvotes_count: 0,
      shares_count: 0,
      quotes_count: 0,
      comments_count: 0,
      ...overrides,
    };
  }

  function makeNotif(overrides: Partial<Notification> & { id: string; type: Notification['type'] }): Notification {
    return {
      recipient_id: viewerId,
      sender,
      target_publication_id: null,
      status: 'seen',
      created_at: new Date().toISOString(),
      ...overrides,
    };
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (p) => p);
    vi.spyOn(ShadowbanVisibilityService, 'getExcludedIdsForViewer').mockResolvedValue([]);
    vi.spyOn(MongoNotificationRepository, 'countPending').mockResolvedValue(0);
  });

  it('rejects invalid filter query parameter with 400', async () => {
    const res = await request(server.app)
      .get('/notifications?filter=invalid')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
  });

  it('GET /notifications?filter=quotes returns only quote notifications with target_publication_id', async () => {
    const quotePub = makePub({ id: 'pub-quote-1', type: 'quote', content: 'Buen post' });
    const listSpy = vi.spyOn(MongoNotificationRepository, 'listByRecipient').mockResolvedValue([
      makeNotif({ id: 'n-quote-1', type: 'quote', target_publication_id: 'pub-quote-1' }),
      makeNotif({ id: 'n-quote-null', type: 'quote', target_publication_id: null }),
      makeNotif({ id: 'n-comment-1', type: 'comment', target_publication_id: 'pub-reply-1' }),
      makeNotif({ id: 'n-follow-1', type: 'follow', target_publication_id: null }),
    ]);
    vi.spyOn(MongoPublicationRepository, 'findManyByIds').mockResolvedValue([quotePub]);

    const res = await request(server.app)
      .get('/notifications?filter=quotes&limit=20')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(listSpy).toHaveBeenCalledWith(viewerId, 21, null, {
      types: ['quote'],
      requireTargetPublication: true,
    });
    expect(res.body.data.notifications.map((n: Notification) => n.id)).toEqual(['n-quote-1']);
    expect(res.body.data.notifications[0].target_publication?.content).toBe('Buen post');
  });

  it('GET /notifications?filter=mentions applies exact body, reply_mentions, unmention, quote, and legacy rules', async () => {
    const pubs: Publication[] = [
      makePub({ id: 'pub-post-mention', type: 'default', content: `Mira @${viewerUsername}!` }),
      makePub({ id: 'pub-quote-mention', type: 'quote', content: `Citando a @${viewerUsername}` }),
      makePub({ id: 'pub-quote-nomention', type: 'quote', content: 'Cita sin mención explícita' }),
      makePub({
        id: 'pub-reply-accumulated',
        type: 'reply',
        content: 'Totalmente de acuerdo',
        reply_mentions: [{ id: viewerId, username: viewerUsername }],
      }),
      makePub({
        id: 'pub-reply-comment-active',
        type: 'reply',
        content: 'Respondiendo a tu post',
        reply_mentions: [{ id: viewerId, username: viewerUsername }],
      }),
      makePub({
        id: 'pub-reply-legacy',
        type: 'reply',
        content: 'Respuesta legacy sin reply_mentions',
      }),
      makePub({
        id: 'pub-reply-unmentioned',
        type: 'reply',
        content: 'Ya no deberías ver esto',
        reply_mentions: [],
        is_unmentioned_in_thread: true,
      }),
      makePub({
        id: 'pub-reply-unmentioned-array',
        type: 'reply',
        content: 'Otra respuesta desmencionada',
        unmentioned_usernames: [viewerUsername],
      }),
      makePub({
        id: 'pub-reply-other-mention',
        type: 'reply',
        content: 'Solo para @alguien_mas',
        reply_mentions: [{ id: 'u-other', username: 'alguien_mas' }],
      }),
    ];

    const notifications: Notification[] = [
      makeNotif({ id: 'n-post-mention', type: 'mention', target_publication_id: 'pub-post-mention' }),
      makeNotif({ id: 'n-quote-mention', type: 'quote', target_publication_id: 'pub-quote-mention' }),
      makeNotif({ id: 'n-quote-nomention', type: 'quote', target_publication_id: 'pub-quote-nomention' }),
      makeNotif({ id: 'n-reply-acc', type: 'mention', target_publication_id: 'pub-reply-accumulated' }),
      makeNotif({ id: 'n-reply-comment', type: 'comment', target_publication_id: 'pub-reply-comment-active' }),
      makeNotif({ id: 'n-reply-legacy', type: 'comment', target_publication_id: 'pub-reply-legacy' }),
      makeNotif({ id: 'n-reply-unmentioned', type: 'comment', target_publication_id: 'pub-reply-unmentioned' }),
      makeNotif({ id: 'n-reply-unmentioned-arr', type: 'mention', target_publication_id: 'pub-reply-unmentioned-array' }),
      makeNotif({ id: 'n-reply-other', type: 'comment', target_publication_id: 'pub-reply-other-mention' }),
      makeNotif({ id: 'n-deleted-pub', type: 'mention', target_publication_id: 'pub-missing' }),
      makeNotif({ id: 'n-chat-mention', type: 'mention', target_publication_id: null }),
      makeNotif({ id: 'n-upvote', type: 'upvote', target_publication_id: 'pub-post-mention' }),
      makeNotif({ id: 'n-share', type: 'share', target_publication_id: 'pub-post-mention' }),
      makeNotif({ id: 'n-follow', type: 'follow', target_publication_id: null }),
    ];

    vi.spyOn(MongoNotificationRepository, 'listByRecipient').mockResolvedValue(notifications);
    vi.spyOn(MongoPublicationRepository, 'findManyByIds').mockResolvedValue(pubs);

    const res = await request(server.app)
      .get('/notifications?filter=mentions&limit=20')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.notifications.map((n: Notification) => n.id)).toEqual([
      'n-post-mention',
      'n-quote-mention',
      'n-reply-acc',
      'n-reply-comment',
      'n-reply-legacy',
    ]);
  });

  it('paginates across multiple batches and computes accurate nextCursor when filtering', async () => {
    const batch1: Notification[] = [
      makeNotif({ id: 'n-1', type: 'quote', target_publication_id: 'q-1' }),
      makeNotif({ id: 'n-2', type: 'quote', target_publication_id: 'q-2' }),
      makeNotif({ id: 'n-3', type: 'comment', target_publication_id: 'r-1' }),
    ];
    const batch2: Notification[] = [
      makeNotif({ id: 'n-4', type: 'quote', target_publication_id: 'q-3' }),
      makeNotif({ id: 'n-5', type: 'mention', target_publication_id: 'm-1' }),
    ];

    const listSpy = vi.spyOn(MongoNotificationRepository, 'listByRecipient')
      .mockResolvedValueOnce(batch1)
      .mockResolvedValueOnce(batch2);

    vi.spyOn(MongoPublicationRepository, 'findManyByIds').mockImplementation(async (ids) =>
      ids.map((id) => {
        if (id.startsWith('q-')) return makePub({ id, type: 'quote', content: 'Sin mención' });
        if (id === 'r-1') return makePub({ id, type: 'reply', content: 'Sin mención', reply_mentions: [] });
        return makePub({ id, type: 'default', content: `Hola @${viewerUsername}`, author: viewerAuthor });
      })
    );

    const res = await request(server.app)
      .get('/notifications?filter=mentions&limit=2')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(listSpy).toHaveBeenCalledTimes(2);
    expect(res.body.data.notifications.map((n: Notification) => n.id)).toEqual(['n-5']);
    expect(res.body.data.hasMore).toBe(false);
    expect(res.body.data.nextCursor).toBeNull();
  });

  it('keeps nextCursor aligned to last returned item when matched exceeds pageSize', async () => {
    const batch: Notification[] = [
      makeNotif({ id: 'm-1', type: 'mention', target_publication_id: 'p-1' }),
      makeNotif({ id: 'm-2', type: 'mention', target_publication_id: 'p-2' }),
      makeNotif({ id: 'm-3', type: 'mention', target_publication_id: 'p-3' }),
    ];
    vi.spyOn(MongoNotificationRepository, 'listByRecipient')
      .mockResolvedValueOnce([batch[0], batch[1]])
      .mockResolvedValueOnce([batch[2]]);

    vi.spyOn(MongoPublicationRepository, 'findManyByIds').mockImplementation(async (ids) =>
      ids.map((id) => makePub({ id, type: 'default', content: `Hola @${viewerUsername}` }))
    );

    const res = await request(server.app)
      .get('/notifications?filter=mentions&limit=1')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.notifications.map((n: Notification) => n.id)).toEqual(['m-1']);
    expect(res.body.data.hasMore).toBe(true);
    expect(res.body.data.nextCursor).toBe('m-1');
  });
});
