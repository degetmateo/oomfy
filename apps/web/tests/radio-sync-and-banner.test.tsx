import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  computeClockOffset,
  computeExpectedPositionMs,
  formatRadioTime,
  hasTrackPlaybackRestarted,
  parseYouTubeUrlOrId,
  shouldCorrectDrift,
  shouldSkipDriftSeek,
} from '../src/utils/radioSyncMath.js';
import { RadioAsideBanner } from '../src/components/radio/RadioAsideBanner.js';
import { RadioMiniBar } from '../src/components/radio/RadioMiniBar.js';
import { RadioRuntimeHost } from '../src/components/radio/RadioRuntimeHost.js';
import { Aside } from '../src/components/layout/Aside.js';
import { YouTubeRadioPlayer } from '../src/components/radio/YouTubeRadioPlayer.js';
import { RadioView } from '../src/views/RadioView.js';
import {
  clampFloatingPosition,
  getDefaultMiniBarPosition,
  RADIO_MINIBAR_STORAGE_KEY,
} from '../src/hooks/useDraggableFloatingPosition.js';
import { ApiClient } from '../src/services/api.js';
import { SocketClient } from '../src/services/socket.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useRadioStore } from '../src/stores/radioStore.js';
import { useUIStore } from '../src/stores/uiStore.js';
import { resetYouTubeLoaderForTests } from '../src/utils/youtubeIframeLoader.js';

function createMockSocket() {
  const listeners = new Map<string, Set<Function>>();
  return {
    connected: true,
    on: (ev: string, fn: Function) => {
      if (!listeners.has(ev)) listeners.set(ev, new Set());
      listeners.get(ev)!.add(fn);
    },
    off: (ev: string, fn: Function) => listeners.get(ev)?.delete(fn),
    emit: vi.fn(),
    trigger: (ev: string, data?: any) => listeners.get(ev)?.forEach((fn) => fn(data)),
  };
}

describe('oomfy Radio Sync Math & Desktop Interactive Banner', () => {
  const origMatchMedia = window.matchMedia;
  const origYT = (window as any).YT;
  let mockSocket: ReturnType<typeof createMockSocket>;

  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.removeItem(RADIO_MINIBAR_STORAGE_KEY);
    useRadioStore.getState().resetAll();
    resetYouTubeLoaderForTests();
    useAuthStore.setState({
      isAuthenticated: true,
      token: 'tok',
      user: { id: 'u1', username: 'host_user', name: 'Host User', role: 'member' } as any,
      isLoading: false,
    });
    mockSocket = createMockSocket();
    vi.spyOn(SocketClient, 'getSocket').mockReturnValue(mockSocket as any);
    vi.spyOn(SocketClient, 'isConnected').mockReturnValue(true);
    window.matchMedia = vi.fn().mockImplementation((q: string) => ({
      matches: q.includes('min-width: 1024px'),
      media: q,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })) as any;
  });

  afterEach(() => {
    window.matchMedia = origMatchMedia;
    (window as any).YT = origYT;
    window.localStorage.removeItem(RADIO_MINIBAR_STORAGE_KEY);
    useRadioStore.getState().resetAll();
  });

  it('computes clockOffset, expected playback position, >2s drift threshold, and parses YouTube URLs', () => {
    expect(computeClockOffset(105_000, 100_000)).toBe(5000);
    expect(
      computeExpectedPositionMs(
        {
          status: 'playing',
          startedAt: 90_000,
          pausedAtMs: 0,
          currentTrack: {
            id: '1', trackId: 'dQw4w9WgXcQ', provider: 'youtube', title: 'Rick',
            durationMs: 150_000, addedBy: 'u1', addedByUsername: 'u1', addedAt: 1,
          },
        },
        5000,
        100_000
      )
    ).toBe(15_000);

    expect(
      computeExpectedPositionMs(
        {
          status: 'paused',
          startedAt: 90_000,
          pausedAtMs: 32_500,
          currentTrack: {
            id: '1', trackId: 'dQw4w9WgXcQ', provider: 'youtube', title: 'Rick',
            durationMs: 150_000, addedBy: 'u1', addedByUsername: 'u1', addedAt: 1,
          },
        },
        5000,
        100_000
      )
    ).toBe(32_500);

    expect(shouldCorrectDrift(15_000, 16_900, 2000)).toBe(false);
    expect(shouldCorrectDrift(15_000, 17_100, 2000)).toBe(true);

    expect(parseYouTubeUrlOrId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeUrlOrId('https://www.youtube.com/shorts/jfKfPfy7dkc')).toBe('jfKfPfy7dkc');
    expect(parseYouTubeUrlOrId('https://youtu.be/LXb3EKWsInQ')).toBe('LXb3EKWsInQ');
    expect(parseYouTubeUrlOrId('not-a-valid-id')).toBeNull();
    expect(formatRadioTime(125_000)).toBe('2:05');
  });

  it('hides RadioAsideBanner on mobile and gates YouTube player mount behind explicit "Sintonizar" click on desktop', async () => {
    const sampleRoomSummary = {
      roomId: 'room-12345678',
      hostId: 'u2',
      hostUsername: 'dj_luna',
      hostName: 'DJ Luna',
      hostIconUrl: null,
      title: 'Synthwave Radio',
      description: 'Solo temazos',
      coverUrl: null,
      status: 'playing' as const,
      createdAt: Date.now() - 30_000,
      currentTrack: {
        id: 't1',
        trackId: 'dQw4w9WgXcQ',
        provider: 'youtube' as const,
        title: 'Rick Astley - Never Gonna Give You Up',
        durationMs: 150_000,
        addedBy: 'u2',
        addedByUsername: 'dj_luna',
        addedAt: Date.now() - 30_000,
      },
      startedAt: Date.now() - 25_000,
      pausedAtMs: 0,
      isLoopEnabled: false,
      listenerCount: 4,
      queueLength: 1,
    };

    const sampleFullRoom = { ...sampleRoomSummary, queue: [], historyCount: 0 };
    const mockPlayer = {
      playVideo: vi.fn(),
      pauseVideo: vi.fn(),
      seekTo: vi.fn(),
      mute: vi.fn(),
      unMute: vi.fn(),
      setVolume: vi.fn(),
      getCurrentTime: vi.fn().mockReturnValue(25),
      getDuration: vi.fn().mockReturnValue(150),
      destroy: vi.fn(),
    };
    (window as any).YT = {
      PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
      Player: vi.fn().mockImplementation((_el: any, opts: any) => {
        setTimeout(() => opts.events?.onReady?.({ target: mockPlayer }), 0);
        return mockPlayer;
      }),
    };

    vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url.startsWith('/radios')) {
        return { success: true, data: [sampleRoomSummary], serverTime: Date.now() } as any;
      }
      return { success: true, data: [] } as any;
    });
    mockSocket.emit.mockImplementation((ev: string, _payload: any, ack?: Function) => {
      if (ev === 'radio:join') ack?.({ ok: true, serverTime: Date.now(), room: { ...sampleFullRoom, listenerCount: 5 } });
      if (ev === 'radio:chat_message') ack?.({ ok: true });
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { findByText } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <RadioAsideBanner />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await findByText('Synthwave Radio')).toBeInTheDocument();
    // Browser autoplay gate: player must NOT mount until explicit click on "Sintonizar"
    expect(screen.queryByTestId('youtube-radio-player')).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sintonizar' }));
    });

    expect(screen.getByTestId('youtube-radio-player')).toBeInTheDocument();
    expect((window as any).YT.Player).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        host: 'https://www.youtube.com',
        playerVars: expect.objectContaining({
          enablejsapi: 1,
          origin: window.location.origin,
        }),
      })
    );
    expect(screen.getByText('5')).toBeInTheDocument();

    // Live listener update via Socket.IO
    act(() => {
      mockSocket.trigger('radio:listeners_updated', { roomId: 'room-12345678', listenerCount: 12, serverTime: Date.now() });
    });
    expect(screen.getByText('12')).toBeInTheDocument();

    // Ephemeral chat tab + reaction + message
    fireEvent.click(screen.getByRole('tab', { name: /chat/i }));
    act(() => {
      mockSocket.trigger('radio:chat_message', {
        id: 'c1', roomId: 'room-12345678', userId: 'u2', username: 'dj_luna',
        name: 'DJ Luna', iconUrl: null, content: 'Bienvenidos!', createdAt: new Date().toISOString(),
      });
    });
    expect(screen.getByText('Bienvenidos!')).toBeInTheDocument();

    // Mobile viewport (< 1024px) hides desktop RadioAsideBanner completely
    window.matchMedia = vi.fn().mockReturnValue({ matches: false } as any);
    const mobileQc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const mobileView = render(
      <QueryClientProvider client={mobileQc}>
        <MemoryRouter>
          <RadioAsideBanner />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(mobileView.container.firstChild).toBeNull();
  });

  it('opens accessible <dialog closedby="any"> modal to create a radio and exposes host playback controls', async () => {
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [], serverTime: Date.now() } as any);
    vi.spyOn(ApiClient, 'post').mockResolvedValue({
      success: true,
      serverTime: Date.now(),
      data: {
        roomId: 'room-created-1',
        hostId: 'u1',
        hostUsername: 'host_user',
        hostName: 'Host User',
        hostIconUrl: null,
        title: 'Indie Coding Mix',
        description: '',
        coverUrl: null,
        status: 'playing',
        createdAt: Date.now(),
        currentTrack: {
          id: 't1',
          trackId: 'jfKfPfy7dkc',
          provider: 'youtube',
          title: 'Lofi Beats',
          durationMs: 0,
          addedBy: 'u1',
          addedByUsername: 'host_user',
          addedAt: Date.now(),
        },
        startedAt: Date.now(),
        pausedAtMs: 0,
        isLoopEnabled: false,
        peakListeners: 1,
        tracksPlayedCount: 1,
        queue: [],
        listenerCount: 1,
        historyCount: 0,
      },
    } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <RadioAsideBanner />
        </MemoryRouter>
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /crear/i }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('closedby', 'any');

    fireEvent.change(screen.getByLabelText(/título de la sala/i), { target: { value: 'Indie Coding Mix' } });
    fireEvent.change(screen.getByLabelText(/enlace o id de youtube inicial/i), { target: { value: 'https://www.youtube.com/shorts/jfKfPfy7dkc' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /salir al aire/i }));
    });

    expect(screen.getByText('Indie Coding Mix')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Canción anterior' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pausar radio' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Siguiente canción' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activar bucle' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Finalizar radio' })).toBeInTheDocument();
  });

  it('prevents last-second seekTo infinite loop on ENDED state, destroys player when track finishes, supports single-track loop restart, and always unlocks host on endRoom', async () => {
    expect(shouldSkipDriftSeek(0, 10_000, 150_000)).toBe(true);
    expect(shouldSkipDriftSeek(1, 148_600, 150_000)).toBe(true);
    expect(shouldSkipDriftSeek(1, 50_000, 150_000)).toBe(false);
    expect(hasTrackPlaybackRestarted('dQw4w9WgXcQ', 'dQw4w9WgXcQ', 1000, 2000)).toBe(true);

    vi.useFakeTimers();
    try {
      const mockPlayer = {
        playVideo: vi.fn(),
        pauseVideo: vi.fn(),
        seekTo: vi.fn(),
        mute: vi.fn(),
        unMute: vi.fn(),
        setVolume: vi.fn(),
        getPlayerState: vi.fn().mockReturnValue(0), // ENDED
        getCurrentTime: vi.fn().mockReturnValue(149),
        getDuration: vi.fn().mockReturnValue(150),
        destroy: vi.fn(),
      };
      (window as any).YT = {
        PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
        Player: vi.fn().mockImplementation(function (_el: any, opts: any) {
          opts.events?.onReady?.({ target: mockPlayer });
          return mockPlayer;
        }),
      };

      const onTrackEnded = vi.fn();
      const baseRoom: any = {
        roomId: 'room-loop-1',
        hostId: 'u1',
        hostUsername: 'host_user',
        hostName: 'Host User',
        hostIconUrl: null,
        title: 'Bugfix FM',
        description: '',
        coverUrl: null,
        status: 'playing',
        createdAt: 1000,
        startedAt: Date.now() - 10_000,
        pausedAtMs: 0,
        isLoopEnabled: true,
        peakListeners: 1,
        tracksPlayedCount: 1,
        queue: [],
        listenerCount: 1,
        historyCount: 0,
        currentTrack: {
          id: 't1',
          trackId: 'dQw4w9WgXcQ',
          provider: 'youtube',
          title: 'Last Track',
          durationMs: 150_000,
          addedBy: 'u1',
          addedByUsername: 'host_user',
          addedAt: 1000,
        },
      };

      const { rerender } = render(
        <YouTubeRadioPlayer
          room={baseRoom}
          clockOffset={0}
          isTunedIn
          isHost
          isMuted={false}
          volume={70}
          onTrackEnded={onTrackEnded}
          onDurationDetected={vi.fn()}
        />
      );

      await act(async () => {
        await Promise.resolve();
      });

      mockPlayer.seekTo.mockClear();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });

      // Crucial regression check: drift interval MUST NOT seekTo while YT player state === ENDED (0)
      expect(mockPlayer.seekTo).not.toHaveBeenCalled();
      expect(onTrackEnded).toHaveBeenCalledTimes(1);

      // Single-track loop restarts with a new startedAt -> seeks cleanly back to ~0s
      await act(async () => {
        rerender(
          <YouTubeRadioPlayer
            room={{ ...baseRoom, startedAt: Date.now() }}
            clockOffset={0}
            isTunedIn
            isHost
            isMuted={false}
            volume={70}
            onTrackEnded={onTrackEnded}
            onDurationDetected={vi.fn()}
          />
        );
      });
      expect(mockPlayer.seekTo).toHaveBeenCalled();

      // Transitioning to currentTrack: null destroys the YT player cleanly
      await act(async () => {
        rerender(
          <YouTubeRadioPlayer
            room={{ ...baseRoom, currentTrack: null, status: 'paused' }}
            clockOffset={0}
            isTunedIn
            isHost
            isMuted={false}
            volume={70}
            onTrackEnded={onTrackEnded}
            onDurationDetected={vi.fn()}
          />
        );
      });
      expect(mockPlayer.destroy).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }

    // Host endRoom always resets UI even if socket ack fails AND REST delete fails
    useRadioStore.getState().setCurrentRoom({
      roomId: 'room-zombie-1',
      hostId: 'u1',
      hostUsername: 'host_user',
      hostName: 'Host User',
      hostIconUrl: null,
      title: 'Zombie FM',
      description: '',
      coverUrl: null,
      status: 'paused',
      createdAt: Date.now(),
      currentTrack: null,
      startedAt: 0,
      pausedAtMs: 0,
      isLoopEnabled: false,
      peakListeners: 1,
      tracksPlayedCount: 1,
      queue: [],
      listenerCount: 1,
      historyCount: 1,
    });
    useRadioStore.getState().setTunedIn(true);
    mockSocket.emit.mockImplementation((_ev: string, _payload: any, ack?: Function) => {
      ack?.({ ok: false, error: 'Room missing' });
    });
    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [], serverTime: Date.now() } as any);
    vi.spyOn(ApiClient, 'delete').mockRejectedValue(new Error('404'));

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <RadioAsideBanner />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Finalizar radio' }));
    });
    expect(useRadioStore.getState().currentRoom).toBeNull();
    expect(useRadioStore.getState().isTunedIn).toBe(false);
  });

  it('hides Radio Oomfy and "A quién seguir" banners and fetches zero endpoints when unauthenticated', () => {
    useAuthStore.setState({ isAuthenticated: false, token: null, user: null, isLoading: false });
    const getSpy = vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [] } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <Aside />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.queryByText(/radio oomfy/i)).toBeNull();
    expect(screen.queryByText(/a quién seguir/i)).toBeNull();
    expect(screen.getByText(/¿nuevo en oomfy\?/i)).toBeInTheDocument();
    expect(getSpy).not.toHaveBeenCalled();
  });

  it('keeps YouTube playback running across / -> /chats -> /radio without destroying iframe and renders RadioMiniBar when hidden', async () => {
    const sampleRoomSummary = {
      roomId: 'room-bg-1',
      hostId: 'u2',
      hostUsername: 'dj_bg',
      hostName: 'DJ Background',
      hostIconUrl: null,
      title: 'Night Drive Radio',
      description: '',
      coverUrl: null,
      status: 'playing' as const,
      createdAt: Date.now() - 20_000,
      currentTrack: {
        id: 't1',
        trackId: 'dQw4w9WgXcQ',
        provider: 'youtube' as const,
        title: 'Midnight Track',
        durationMs: 180_000,
        addedBy: 'u2',
        addedByUsername: 'dj_bg',
        addedAt: Date.now() - 20_000,
      },
      startedAt: Date.now() - 10_000,
      pausedAtMs: 0,
      isLoopEnabled: false,
      listenerCount: 3,
      queueLength: 0,
    };
    const mockPlayer = {
      playVideo: vi.fn(),
      pauseVideo: vi.fn(),
      seekTo: vi.fn(),
      mute: vi.fn(),
      unMute: vi.fn(),
      setVolume: vi.fn(),
      getPlayerState: vi.fn().mockReturnValue(1),
      getCurrentTime: vi.fn().mockReturnValue(10),
      getDuration: vi.fn().mockReturnValue(180),
      destroy: vi.fn(),
    };
    (window as any).YT = {
      PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
      Player: vi.fn().mockImplementation((_el: any, opts: any) => {
        setTimeout(() => opts.events?.onReady?.({ target: mockPlayer }), 0);
        return mockPlayer;
      }),
    };

    vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url.startsWith('/radios')) {
        return { success: true, data: [sampleRoomSummary], serverTime: Date.now() } as any;
      }
      return { success: true, data: [] } as any;
    });
    mockSocket.emit.mockImplementation((ev: string, _payload: any, ack?: Function) => {
      if (ev === 'radio:join') ack?.({ ok: true, serverTime: Date.now(), room: { ...sampleRoomSummary, queue: [], historyCount: 0 } });
    });

    let navFn: (to: string) => void = () => {};
    const NavHelper: React.FC = () => {
      const navigate = useNavigate();
      navFn = (to: string) => navigate(to);
      return null;
    };

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/']}>
          <RadioRuntimeHost>
            <NavHelper />
            <Routes>
              <Route path="/" element={<Aside />} />
              <Route path="/chats" element={<div data-testid="chats-placeholder">Chats</div>} />
              <Route path="/radio" element={<RadioView />} />
            </Routes>
          </RadioRuntimeHost>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText('Night Drive Radio')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sintonizar' }));
    });

    expect(screen.getByTestId('youtube-radio-player-engine')).toBeInTheDocument();
    expect(screen.getByTestId('radio-track-stage')).toBeInTheDocument();
    expect(screen.queryByTestId('radio-mini-bar')).toBeNull();
    expect((window as any).YT.Player).toHaveBeenCalledTimes(1);

    // Navigate to /chats: Aside unmounts, iframe stays alive & RadioMiniBar appears
    act(() => {
      navFn('/chats');
    });
    expect(screen.getByTestId('chats-placeholder')).toBeInTheDocument();
    expect(screen.getByTestId('youtube-radio-player-engine')).toBeInTheDocument();
    expect(screen.getByTestId('radio-mini-bar')).toBeInTheDocument();
    expect(mockPlayer.destroy).not.toHaveBeenCalled();
    expect((window as any).YT.Player).toHaveBeenCalledTimes(1);

    // Navigate to /radio: RadioView mounts with RadioTrackStage & RadioMiniBar hides cleanly
    act(() => {
      navFn('/radio');
    });
    expect(screen.getByTestId('radio-track-stage')).toBeInTheDocument();
    expect(screen.queryByTestId('radio-mini-bar')).toBeNull();
    expect(mockPlayer.destroy).not.toHaveBeenCalled();
    expect((window as any).YT.Player).toHaveBeenCalledTimes(1);
  });

  it('supports mobile /radio view and hides RadioMiniBar inside active mobile chat rooms without stopping background audio', async () => {
    window.matchMedia = vi.fn().mockImplementation(() => ({
      matches: false,
      media: '',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })) as any;
    useUIStore.setState({ isMobileChatRoomOpen: false });

    const mobileRoomSummary = {
      roomId: 'room-mob-1',
      hostId: 'u2',
      hostUsername: 'dj_mob',
      hostName: 'DJ Mobile',
      hostIconUrl: null,
      title: 'Pocket FM',
      description: '',
      coverUrl: null,
      status: 'playing' as const,
      createdAt: Date.now() - 15_000,
      currentTrack: {
        id: 'tm1',
        trackId: 'LXb3EKWsInQ',
        provider: 'youtube' as const,
        title: 'Costa Rica Beat',
        durationMs: 120_000,
        addedBy: 'u2',
        addedByUsername: 'dj_mob',
        addedAt: Date.now() - 15_000,
      },
      startedAt: Date.now() - 5_000,
      pausedAtMs: 0,
      isLoopEnabled: false,
      listenerCount: 2,
      queueLength: 0,
    };
    const mockPlayer = {
      playVideo: vi.fn(),
      pauseVideo: vi.fn(),
      seekTo: vi.fn(),
      mute: vi.fn(),
      unMute: vi.fn(),
      setVolume: vi.fn(),
      getPlayerState: vi.fn().mockReturnValue(1),
      getCurrentTime: vi.fn().mockReturnValue(5),
      getDuration: vi.fn().mockReturnValue(120),
      destroy: vi.fn(),
    };
    (window as any).YT = {
      PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
      Player: vi.fn().mockImplementation((_el: any, opts: any) => {
        setTimeout(() => opts.events?.onReady?.({ target: mockPlayer }), 0);
        return mockPlayer;
      }),
    };

    vi.spyOn(ApiClient, 'get').mockResolvedValue({ success: true, data: [mobileRoomSummary], serverTime: Date.now() } as any);
    mockSocket.emit.mockImplementation((ev: string, _payload: any, ack?: Function) => {
      if (ev === 'radio:join') ack?.({ ok: true, serverTime: Date.now(), room: { ...mobileRoomSummary, queue: [], historyCount: 0 } });
    });

    let navFn: (to: string) => void = () => {};
    const NavHelper: React.FC = () => {
      const navigate = useNavigate();
      navFn = (to: string) => navigate(to);
      return null;
    };

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/radio']}>
          <RadioRuntimeHost>
            <NavHelper />
            <Routes>
              <Route path="/radio" element={<RadioView />} />
              <Route path="/" element={<div data-testid="mobile-home">Home</div>} />
            </Routes>
          </RadioRuntimeHost>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText('Pocket FM')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /crear/i })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sintonizar' }));
    });
    expect(screen.getByTestId('youtube-radio-player-engine')).toBeInTheDocument();
    expect(screen.queryByTestId('radio-mini-bar')).toBeNull();

    // Moving to mobile feed shows RadioMiniBar while audio keeps playing
    act(() => {
      navFn('/');
    });
    expect(screen.getByTestId('radio-mini-bar')).toBeInTheDocument();
    expect(screen.getByTestId('youtube-radio-player-engine')).toBeInTheDocument();

    // Inside active mobile chat room, RadioMiniBar hides to preserve keyboard/composer UX while player stays mounted
    act(() => {
      useUIStore.setState({ isMobileChatRoomOpen: true });
    });
    expect(screen.queryByTestId('radio-mini-bar')).toBeNull();
    expect(screen.getByTestId('youtube-radio-player-engine')).toBeInTheDocument();
    expect(mockPlayer.destroy).not.toHaveBeenCalled();

    act(() => {
      useUIStore.setState({ isMobileChatRoomOpen: false });
    });
  });

  it('allows dragging RadioMiniBar across viewport, clamps bounds, suppresses click after drag, supports arrow keys, and persists position', () => {
    expect(
      clampFloatingPosition({ x: -50, y: 2000 }, { width: 288, height: 54 }, { width: 800, height: 600 })
    ).toEqual({ x: 8, y: 538 });
    expect(getDefaultMiniBarPosition({ width: 288, height: 54 }, { width: 800, height: 600 })).toEqual({
      x: 500,
      y: 72,
    });

    window.innerWidth = 1024;
    window.innerHeight = 768;

    useRadioStore.getState().setCurrentRoom({
      roomId: 'room-drag-1',
      hostId: 'u2',
      hostUsername: 'dj_drag',
      hostName: 'DJ Drag',
      hostIconUrl: null,
      title: 'Draggable FM',
      description: '',
      coverUrl: null,
      status: 'playing',
      createdAt: 1000,
      startedAt: 1000,
      pausedAtMs: 0,
      isLoopEnabled: false,
      peakListeners: 1,
      tracksPlayedCount: 1,
      queue: [],
      listenerCount: 2,
      historyCount: 0,
      currentTrack: {
        id: 'td1',
        trackId: 'dQw4w9WgXcQ',
        provider: 'youtube',
        title: 'Floating Beat',
        durationMs: 120_000,
        addedBy: 'u2',
        addedByUsername: 'dj_drag',
        addedAt: 1000,
      },
    });
    useRadioStore.getState().setTunedIn(true);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/chats']}>
          <Routes>
            <Route path="/chats" element={<RadioMiniBar />} />
            <Route path="/radio" element={<div data-testid="radio-page-navigated">Radio Page</div>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const origPointerEvent = (window as any).PointerEvent;
    (window as any).PointerEvent = window.MouseEvent;
    try {
      const bar = screen.getByTestId('radio-mini-bar');
      const handle = screen.getByTestId('radio-mini-bar-drag-handle');
      const link = screen.getByRole('link', { name: /Draggable FM/i });

      const defaultPos = getDefaultMiniBarPosition({ width: 288, height: 54 }, { width: 1024, height: 768 });
      expect(bar.style.transform).toBe(`translate3d(${defaultPos.x}px, ${defaultPos.y}px, 0)`);

      const dispatchWindowPointer = (type: string, coords?: { clientX: number; clientY: number }) => {
        const ev = new window.MouseEvent(type, { bubbles: true, ...(coords || {}) });
        if (type === 'pointerdown') Object.assign(ev, { pointerType: 'mouse' });
        act(() => {
          window.dispatchEvent(ev);
        });
      };

      // Drag via link past 5px threshold -> moves bar, persists position, and prevents accidental navigation click
      fireEvent.pointerDown(link, { button: 0, clientX: 500, clientY: 100 });
      dispatchWindowPointer('pointermove', { clientX: 300, clientY: 220 });
      dispatchWindowPointer('pointerup');

      const expectedAfterDrag = clampFloatingPosition(
        { x: defaultPos.x - 200, y: defaultPos.y + 120 },
        { width: 288, height: 54 },
        { width: 1024, height: 768 }
      );
      expect(bar.style.transform).toBe(`translate3d(${expectedAfterDrag.x}px, ${expectedAfterDrag.y}px, 0)`);
      expect(JSON.parse(window.localStorage.getItem(RADIO_MINIBAR_STORAGE_KEY) || '{}')).toEqual(expectedAfterDrag);

      // Click fired right after drag must NOT navigate away to /radio
      fireEvent.click(link);
      expect(screen.queryByTestId('radio-page-navigated')).toBeNull();

      // Keyboard arrow nudge updates position & persists
      fireEvent.keyDown(handle, { key: 'ArrowLeft' });
      fireEvent.keyDown(handle, { key: 'ArrowDown' });
      const expectedAfterArrows = clampFloatingPosition(
        { x: expectedAfterDrag.x - 24, y: expectedAfterDrag.y + 24 },
        { width: 288, height: 54 },
        { width: 1024, height: 768 }
      );
      expect(bar.style.transform).toBe(`translate3d(${expectedAfterArrows.x}px, ${expectedAfterArrows.y}px, 0)`);
      expect(JSON.parse(window.localStorage.getItem(RADIO_MINIBAR_STORAGE_KEY) || '{}')).toEqual(expectedAfterArrows);

      // Clicking without dragging navigates normally to /radio
      fireEvent.pointerDown(link, { button: 0, clientX: 300, clientY: 220 });
      dispatchWindowPointer('pointerup');
      fireEvent.click(link);
      expect(screen.getByTestId('radio-page-navigated')).toBeInTheDocument();
    } finally {
      (window as any).PointerEvent = origPointerEvent;
    }
  });
});
