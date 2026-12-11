import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { Server } from '../src/Server.js';
import { TokenService } from '../src/infrastructure/adapters/TokenService.js';
import { AuthSessionValidator } from '../src/services/auth/AuthSessionValidator.js';
import { MongoMemberRepository } from '../src/infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoRadioSummaryRepository } from '../src/infrastructure/radio/MongoRadioSummaryRepository.js';
import { normalizeRedisHash, UpstashRadioStateAdapter } from '../src/infrastructure/radio/UpstashRadioStateAdapter.js';
import { RadioLifecycleHelper } from '../src/services/radio/RadioLifecycleHelper.js';
import { RadioService } from '../src/services/radio/RadioService.js';
import { YouTubePlaylistResolver } from '../src/services/radio/YouTubePlaylistResolver.js';
import { SocketGateway } from '../src/socket/SocketGateway.js';

describe('oomfy Radio MVP API & Realtime Sync Service', () => {
  const server = new Server(5018);

  const hostToken = 'tok-host';
  const listenerToken = 'tok-listener';
  const hostUser = { id: 'host-1', username: 'dj_host', role: 'member', sessionId: 'sess-h1' };
  const listenerUser = { id: 'listener-1', username: 'oyente_1', role: 'member', sessionId: 'sess-l1' };

  beforeEach(() => {
    vi.restoreAllMocks();
    RadioService.resetForTests();
    RadioLifecycleHelper.HOST_DISCONNECT_GRACE_MS = 240_000;

    vi.spyOn(TokenService, 'verifyAccessToken').mockImplementation((t: string) => {
      if (t === hostToken) return hostUser as any;
      if (t === listenerToken) return listenerUser as any;
      throw new Error('Invalid token');
    });
    vi.spyOn(AuthSessionValidator, 'validate').mockImplementation(async (p: any) => p);
    vi.spyOn(MongoMemberRepository, 'findById').mockImplementation(async (id: string) => {
      if (id === hostUser.id) return { id, username: hostUser.username, name: 'DJ Host', icon_url: null } as any;
      return { id, username: listenerUser.username, name: 'Oyente Uno', icon_url: null } as any;
    });
    vi.spyOn(MongoRadioSummaryRepository, 'save').mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    RadioService.resetForTests();
  });

  it('creates room, queues YouTube tracks, enforces host-only controls, and calculates startedAt/pausedAtMs accurately', async () => {
    // 1. Create radio with initial YouTube URL (from verified fixture)
    const createRes = await request(server.app)
      .post('/api/radios')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({
        title: 'Late Night Coding FM',
        description: 'Lo-fi y synth',
        initialTrackUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        initialTrackTitle: 'Rick Astley - Never Gonna Give You Up',
      });

    expect(createRes.status).toBe(201);
    const room = createRes.body.data;
    expect(room.roomId).toBeTruthy();
    expect(room.status).toBe('playing');
    expect(room.currentTrack?.trackId).toBe('dQw4w9WgXcQ');
    expect(room.startedAt).toBeGreaterThan(0);

    // Prevent second concurrent room by same host
    const dupRes = await request(server.app)
      .post('/api/radios')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ title: 'Segunda Radio' });
    expect(dupRes.status).toBe(409);

    // 2. Non-host listener receives 403 on host-only actions
    const forbiddenQueue = await request(server.app)
      .post(`/api/radios/${room.roomId}/queue`)
      .set('Authorization', `Bearer ${listenerToken}`)
      .send({ urlOrId: 'https://youtu.be/LXb3EKWsInQ', title: 'Costa Rica 4K' });
    expect(forbiddenQueue.status).toBe(403);

    const forbiddenControl = await request(server.app)
      .post(`/api/radios/${room.roomId}/control`)
      .set('Authorization', `Bearer ${listenerToken}`)
      .send({ action: 'pause' });
    expect(forbiddenControl.status).toBe(403);

    // 3. Host adds two tracks to queue (youtu.be + shorts)
    const q1 = await request(server.app)
      .post(`/api/radios/${room.roomId}/queue`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ urlOrId: 'https://youtu.be/LXb3EKWsInQ', title: 'Costa Rica 4K', durationMs: 180_000 });
    expect(q1.status).toBe(201);
    expect(q1.body.data.queue).toHaveLength(1);
    expect(q1.body.data.queue[0].trackId).toBe('LXb3EKWsInQ');

    const q2 = await request(server.app)
      .post(`/api/radios/${room.roomId}/queue`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ urlOrId: 'https://www.youtube.com/shorts/jfKfPfy7dkc', title: 'Lofi Beats', durationMs: 120_000 });
    expect(q2.status).toBe(201);
    expect(q2.body.data.queue).toHaveLength(2);

    // 4. Pause -> Seek -> Play recalculates pausedAtMs and startedAt cleanly
    const seekPause = await RadioService.seek(room.roomId, hostUser.id, 45_000);
    expect(seekPause.status).toBe('playing');
    expect(Date.now() - seekPause.startedAt).toBeGreaterThanOrEqual(44_900);

    const paused = await RadioService.pause(room.roomId, hostUser.id);
    expect(paused.status).toBe('paused');
    expect(paused.pausedAtMs).toBeGreaterThanOrEqual(45_000);

    const resumed = await RadioService.play(room.roomId, hostUser.id);
    expect(resumed.status).toBe('playing');
    expect(resumed.pausedAtMs).toBe(0);
    expect(Date.now() - resumed.startedAt).toBeGreaterThanOrEqual(45_000);

    // 5. Skip advances queue to LXb3EKWsInQ
    const skipped = await request(server.app)
      .post(`/api/radios/${room.roomId}/control`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ action: 'skip' });
    expect(skipped.status).toBe(200);
    expect(skipped.body.data.currentTrack?.trackId).toBe('LXb3EKWsInQ');
    expect(skipped.body.data.queue).toHaveLength(1);

    // 6. Auto-advance on handleTrackEnded moves to jfKfPfy7dkc
    const afterEnd = await RadioService.handleTrackEnded(room.roomId, hostUser.id, 'LXb3EKWsInQ');
    expect(afterEnd.currentTrack?.trackId).toBe('jfKfPfy7dkc');
    expect(afterEnd.queue).toHaveLength(0);
    expect(afterEnd.tracksPlayedCount).toBe(3);

    // 7. End room cleans Redis keys and removes from directory
    const endRes = await request(server.app)
      .delete(`/api/radios/${room.roomId}`)
      .set('Authorization', `Bearer ${hostToken}`);
    expect(endRes.status).toBe(200);
    expect(endRes.body.data.tracksPlayedCount).toBe(3);

    const listAfterEnd = await request(server.app)
      .get('/api/radios')
      .set('Authorization', `Bearer ${hostToken}`);
    expect(listAfterEnd.status).toBe(200);
    expect(listAfterEnd.body.data).toHaveLength(0);

    // Unauthenticated guests cannot list/read radios or fetch suggested members
    expect((await request(server.app).get('/api/radios')).status).toBe(401);
    expect((await request(server.app).get(`/api/radios/${room.roomId}`)).status).toBe(401);
    expect((await request(server.app).get('/api/aux/suggested-members')).status).toBe(401);
  });

  it('tracks live listeners accurately, orders active rooms by listenerCount, rate-limits chat, and closes after host grace period', async () => {
    const emitRoomSpy = vi.spyOn(SocketGateway, 'emitToRoom').mockImplementation(() => {});
    vi.spyOn(SocketGateway, 'emitAll').mockImplementation(() => {});

    const r1 = await RadioService.createRoom(hostUser, { title: 'Radio Uno' });
    const r2 = await RadioService.createRoom({ id: 'host-2', username: 'dj_dos' }, { title: 'Radio Dos' });

    // Join listeners (two sockets for same user counts once in Redis SET!)
    await RadioService.joinRoom(r2.roomId, listenerUser.id, 'sock-l1-a');
    await RadioService.joinRoom(r2.roomId, listenerUser.id, 'sock-l1-b');
    await RadioService.joinRoom(r2.roomId, 'listener-2', 'sock-l2');
    await RadioService.joinRoom(r1.roomId, hostUser.id, 'sock-host');

    const directory = await RadioService.listActiveRooms(10, 0);
    expect(directory[0].roomId).toBe(r2.roomId);
    expect(directory[0].listenerCount).toBe(2);
    expect(directory[1].roomId).toBe(r1.roomId);
    expect(directory[1].listenerCount).toBe(1);

    // Removing one of two sockets for listenerUser keeps listenerCount at 2
    await RadioService.leaveRoom(r2.roomId, listenerUser.id, 'sock-l1-a', false);
    const stillTwo = await RadioService.getRoomState(r2.roomId);
    expect(stillTwo.listenerCount).toBe(2);

    // Chat rate limit allows 5 messages/10s and rejects 6th
    for (let i = 1; i <= 5; i++) {
      const msg = await RadioService.sendChatMessage(r1.roomId, listenerUser, `Hola ${i}`);
      expect(msg.content).toBe(`Hola ${i}`);
    }
    await expect(RadioService.sendChatMessage(r1.roomId, listenerUser, 'Spam 6')).rejects.toThrow();

    // Reactions broadcast ephemerally
    const rx = await RadioService.sendReaction(r1.roomId, listenerUser, '🔥');
    expect(rx.emoji).toBe('🔥');

    // Host disconnect triggers grace period and then broadcasts radio:ended
    vi.useFakeTimers();
    RadioLifecycleHelper.HOST_DISCONNECT_GRACE_MS = 3000;
    await RadioService.handleSocketDisconnected('sock-host', hostUser.id);
    expect((await RadioService.getRoomState(r1.roomId)).status).not.toBe('ended');

    await vi.advanceTimersByTimeAsync(3100);
    expect(emitRoomSpy).toHaveBeenCalledWith(
      `radio:${r1.roomId}`,
      'radio:ended',
      expect.objectContaining({ roomId: r1.roomId, reason: 'host_timeout' })
    );
    await expect(RadioService.getRoomState(r1.roomId)).rejects.toThrow();
  });

  it('keeps room responsive after final track ends without loop, supports previous(), and cycles tracks indefinitely with loop enabled', async () => {
    const r = await RadioService.createRoom(hostUser, {
      title: 'Loop & History FM',
      initialTrackUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      initialTrackTitle: 'Track Uno',
    });
    await RadioService.addTrackToQueue(r.roomId, hostUser, {
      urlOrId: 'https://youtu.be/LXb3EKWsInQ',
      title: 'Track Dos',
      durationMs: 90_000,
    });

    // Skip to Track Dos -> ends last track without loop
    const onSecond = await RadioService.skip(r.roomId, hostUser.id);
    expect(onSecond.currentTrack?.trackId).toBe('LXb3EKWsInQ');
    expect(onSecond.historyCount).toBe(1);

    const finished = await RadioService.handleTrackEnded(r.roomId, hostUser.id, 'LXb3EKWsInQ');
    expect(finished.currentTrack).toBeNull();
    expect(finished.status).toBe('paused');
    expect(finished.historyCount).toBe(2);

    // Host can press previous() after finishing all tracks without loop
    const backToDos = await RadioService.previous(r.roomId, hostUser.id);
    expect(backToDos.currentTrack?.trackId).toBe('LXb3EKWsInQ');
    expect(backToDos.status).toBe('playing');

    // Host can toggle loop via REST and cycle seamlessly across both tracks
    const loopRes = await request(server.app)
      .post(`/api/radios/${r.roomId}/control`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ action: 'toggle_loop' });
    expect(loopRes.status).toBe(200);
    expect(loopRes.body.data.isLoopEnabled).toBe(true);

    // Ending Track Dos in loop mode wraps cleanly back to Track Uno and queues Track Dos
    const looped = await RadioService.handleTrackEnded(r.roomId, hostUser.id, 'LXb3EKWsInQ');
    expect(looped.currentTrack?.trackId).toBe('dQw4w9WgXcQ');
    expect(looped.status).toBe('playing');
    expect(looped.queue).toHaveLength(1);
    expect(looped.queue[0].trackId).toBe('LXb3EKWsInQ');

    // Previous on first track in loop mode wraps to Track Dos
    const prevWrap = await request(server.app)
      .post(`/api/radios/${r.roomId}/control`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ action: 'previous' });
    expect(prevWrap.status).toBe(200);
    expect(prevWrap.body.data.currentTrack?.trackId).toBe('LXb3EKWsInQ');

    // Host can still end the room cleanly at any time
    const ended = await RadioService.endRoom(r.roomId, hostUser.id, 'host_ended');
    expect(ended.reason).toBe('host_ended');
  });

  it('UpstashRadioStateAdapter parses flat alternating hgetall arrays returned under automaticDeserialization=false', async () => {
    const sampleTrack = {
      id: 'item-1',
      trackId: 'dQw4w9WgXcQ',
      provider: 'youtube',
      title: 'Upstash Song',
      durationMs: 120_000,
      addedBy: 'host-1',
      addedByUsername: 'dj_host',
      addedAt: 1000,
    };
    const mockWriteClient: any = {
      hgetall: vi.fn(async (key: string) => {
        if (key === 'radio:room:missing') return [];
        return [
          'roomId', 'room-upstash-1',
          'hostId', 'host-1',
          'hostUsername', 'dj_host',
          'hostName', 'DJ Host',
          'hostIconUrl', '',
          'title', 'Upstash FM',
          'description', 'Live',
          'coverUrl', '',
          'status', 'playing',
          'createdAt', '1000',
          'currentTrack', JSON.stringify(sampleTrack),
          'startedAt', '2000',
          'pausedAtMs', '0',
          'isLoopEnabled', 'true',
          'peakListeners', '7',
          'tracksPlayedCount', '3',
        ];
      }),
    };
    const adapter = new UpstashRadioStateAdapter(mockWriteClient, mockWriteClient);

    expect(normalizeRedisHash([])).toBeNull();
    expect(await adapter.getRoom('missing')).toBeNull();

    const parsed = await adapter.getRoom('room-upstash-1');
    expect(parsed).toBeTruthy();
    expect(parsed?.roomId).toBe('room-upstash-1');
    expect(parsed?.hostId).toBe('host-1');
    expect(parsed?.title).toBe('Upstash FM');
    expect(parsed?.isLoopEnabled).toBe(true);
    expect(parsed?.currentTrack?.trackId).toBe('dQw4w9WgXcQ');
    expect(parsed?.peakListeners).toBe(7);
  });

  it('imports all available YouTube playlist videos when creating a room or adding to queue', async () => {
    vi.spyOn(YouTubePlaylistResolver, 'fetchPlaylistTracks').mockResolvedValueOnce([
      {
        trackId: 'dQw4w9WgXcQ',
        title: 'Playlist Song 1',
        thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        durationMs: 180_000,
      },
      {
        trackId: 'LXb3EKWsInQ',
        title: 'Playlist Song 2',
        thumbnailUrl: 'https://i.ytimg.com/vi/LXb3EKWsInQ/hqdefault.jpg',
        durationMs: 210_000,
      },
      {
        trackId: 'jfKfPfy7dkc',
        title: 'Playlist Song 3',
        thumbnailUrl: 'https://i.ytimg.com/vi/jfKfPfy7dkc/hqdefault.jpg',
        durationMs: 150_000,
      },
    ]);

    const createRes = await request(server.app)
      .post('/api/radios')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({
        title: 'Playlist FM',
        initialTrackUrl: 'https://www.youtube.com/playlist?list=PLCreatePlaylist12345',
      });

    expect(createRes.status).toBe(201);
    const room = createRes.body.data;
    expect(room.status).toBe('playing');
    expect(room.currentTrack?.trackId).toBe('dQw4w9WgXcQ');
    expect(room.queue.map((t: any) => t.trackId)).toEqual(['LXb3EKWsInQ', 'jfKfPfy7dkc']);

    vi.spyOn(YouTubePlaylistResolver, 'fetchPlaylistTracks').mockResolvedValueOnce([
      {
        trackId: '9bZkp7q19f0',
        title: 'Playlist Song 4',
        thumbnailUrl: 'https://i.ytimg.com/vi/9bZkp7q19f0/hqdefault.jpg',
        durationMs: 250_000,
      },
      {
        trackId: 'kJQP7kiw5Fk',
        title: 'Playlist Song 5',
        thumbnailUrl: 'https://i.ytimg.com/vi/kJQP7kiw5Fk/hqdefault.jpg',
        durationMs: 280_000,
      },
    ]);

    const queueRes = await request(server.app)
      .post(`/api/radios/${room.roomId}/queue`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ urlOrId: 'https://www.youtube.com/playlist?list=PLQueuePlaylist12345' });

    expect(queueRes.status).toBe(201);
    expect(queueRes.body.addedCount).toBe(2);
    expect(queueRes.body.data.queue.map((t: any) => t.trackId)).toEqual([
      'LXb3EKWsInQ',
      'jfKfPfy7dkc',
      '9bZkp7q19f0',
      'kJQP7kiw5Fk',
    ]);
  });
});
