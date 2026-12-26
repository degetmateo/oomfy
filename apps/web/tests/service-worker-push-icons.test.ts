import { describe, it, expect } from 'vitest';

describe('Service Worker Push Notification Icon Resolution', () => {
  function getApiBase(hostname: string) {
    return (hostname !== 'localhost' && hostname !== '127.0.0.1')
      ? 'https://api.oomfy.online' : '';
  }

  function resolveNotificationIcon(rawIcon: string | null | undefined, hostname = 'oomfy.online'): string {
    if (!rawIcon || typeof rawIcon !== 'string') return '/assets/oomfy-logo-black-bg.png';
    const trimmed = rawIcon.trim();
    if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('data:')) {
      return trimmed;
    }
    if (trimmed.startsWith('/assets/')) {
      return trimmed;
    }
    if (trimmed.startsWith('/members/') || trimmed.startsWith('/api/')) {
      const apiBase = getApiBase(hostname);
      return apiBase ? `${apiBase}${trimmed}` : '/assets/oomfy-logo-black-bg.png';
    }
    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
      return trimmed;
    }
    return '/assets/oomfy-logo-black-bg.png';
  }

  it('preserves external HTTPS avatar URL for user who caused notification', () => {
    const avatar = 'https://i.ibb.co/user-a-avatar.jpg';
    expect(resolveNotificationIcon(avatar)).toBe('https://i.ibb.co/user-a-avatar.jpg');
  });

  it('falls back to default app icon when user has no avatar or icon is empty/null', () => {
    expect(resolveNotificationIcon(null)).toBe('/assets/oomfy-logo-black-bg.png');
    expect(resolveNotificationIcon('')).toBe('/assets/oomfy-logo-black-bg.png');
    expect(resolveNotificationIcon(undefined)).toBe('/assets/oomfy-logo-black-bg.png');
  });

  it('preserves /assets/oomfy-logo-black-bg.png for system / non-user notifications', () => {
    expect(resolveNotificationIcon('/assets/oomfy-logo-black-bg.png')).toBe('/assets/oomfy-logo-black-bg.png');
  });

  it('handles relative paths safely falling back when invalid or without API base', () => {
    expect(resolveNotificationIcon('/members/alice/icon', 'localhost')).toBe('/assets/oomfy-logo-black-bg.png');
    expect(resolveNotificationIcon('/members/alice/icon', 'oomfy.online')).toBe('https://api.oomfy.online/members/alice/icon');
  });

  it('matches CLEAR_NOTIFICATIONS scopes and sets renotify=true for tagged non-silent pushes in sw.js', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const vm = await import('vm');
    const swSource = fs.readFileSync(path.resolve(__dirname, '../public/sw.js'), 'utf8');

    const listeners: Record<string, Function> = {};
    const closed: string[] = [];
    const shown: Array<{ title: string; options: any }> = [];
    const mockNotifications = [
      { tag: 'chat-c1', data: { url: '/chats?id=c1', category: 'messages', chatId: 'c1' }, close: () => closed.push('chat-c1') },
      { tag: 'chat-c2', data: { url: '/chats?id=c2', category: 'messages', chatId: 'c2' }, close: () => closed.push('chat-c2') },
      { tag: 'notif-comment-u1', data: { url: '/publication/p1', category: 'replies', publicationId: 'p1' }, close: () => closed.push('pub-p1') },
      { tag: 'notif-follow-u2', data: { url: '/alice', category: 'follows' }, close: () => closed.push('follow-u2') },
    ];

    const sandbox: any = {
      URL,
      Set,
      Promise,
      console,
      atob: (s: string) => Buffer.from(s, 'base64').toString('binary'),
      location: { origin: 'https://oomfy.online', hostname: 'oomfy.online' },
      clients: { claim: () => Promise.resolve(), matchAll: () => Promise.resolve([]), openWindow: () => Promise.resolve() },
      registration: {
        getNotifications: async () => mockNotifications,
        showNotification: async (title: string, options: any) => { shown.push({ title, options }); },
      },
      addEventListener: (ev: string, fn: Function) => { listeners[ev] = fn; },
    };
    sandbox.self = sandbox;
    vm.runInNewContext(swSource, sandbox);

    // Push event keeps showNotification mandatory and sets renotify=true for tagged non-silent push
    const waits: Promise<any>[] = [];
    listeners['push']({
      data: {
        json: () => ({
          title: 'Bob',
          body: 'Hola',
          url: '/chats?id=c1',
          tag: 'chat-c1',
          data: { category: 'messages', chatId: 'c1' },
        }),
      },
      waitUntil: (p: Promise<any>) => waits.push(p),
    });
    await Promise.all(waits);
    expect(shown).toHaveLength(1);
    expect(shown[0].options.tag).toBe('chat-c1');
    expect(shown[0].options.renotify).toBe(true);
    expect(shown[0].options.data).toEqual({ url: '/chats?id=c1', category: 'messages', chatId: 'c1' });

    // CLEAR_NOTIFICATIONS for chat c1 only closes chat-c1
    closed.length = 0;
    const msgWaits: Promise<any>[] = [];
    listeners['message']({ data: { type: 'CLEAR_NOTIFICATIONS', scope: 'chat', chatId: 'c1' }, waitUntil: (p: Promise<any>) => msgWaits.push(p) });
    await Promise.all(msgWaits);
    expect(closed).toEqual(['chat-c1']);

    // CLEAR_NOTIFICATIONS for publication p1 only closes pub-p1
    closed.length = 0;
    const pubWaits: Promise<any>[] = [];
    listeners['message']({ data: { type: 'CLEAR_NOTIFICATIONS', scope: 'publication', publicationId: 'p1' }, waitUntil: (p: Promise<any>) => pubWaits.push(p) });
    await Promise.all(pubWaits);
    expect(closed).toEqual(['pub-p1']);

    // CLEAR_NOTIFICATIONS for notifications closes non-chat notifications only
    closed.length = 0;
    const notifWaits: Promise<any>[] = [];
    listeners['message']({ data: { type: 'CLEAR_NOTIFICATIONS', scope: 'notifications' }, waitUntil: (p: Promise<any>) => notifWaits.push(p) });
    await Promise.all(notifWaits);
    expect(closed).toEqual(['pub-p1', 'follow-u2']);
  });
});
