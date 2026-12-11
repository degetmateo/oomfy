import React, { useEffect, useRef, useState } from 'react';
import { RadioRoomState } from '@oomfy/shared';
import {
  computeExpectedPositionMs,
  formatRadioTime,
  hasTrackPlaybackRestarted,
  RADIO_DRIFT_THRESHOLD_MS,
  shouldCorrectDrift,
  shouldSkipDriftSeek,
} from '../../utils/radioSyncMath.js';
import { loadYouTubeIframeApi, YTPlayerInstance } from '../../utils/youtubeIframeLoader.js';

interface Props {
  room: RadioRoomState;
  clockOffset: number;
  isTunedIn: boolean;
  isHost: boolean;
  isMuted: boolean;
  volume: number;
  headless?: boolean;
  onTrackEnded: (trackId: string) => void;
  onDurationDetected: (trackId: string, durationMs: number) => void;
  onPlayerErrorChange?: (error: string | null) => void;
}

export const YouTubeRadioPlayer: React.FC<Props> = ({
  room,
  clockOffset,
  isTunedIn,
  isHost,
  isMuted,
  volume,
  headless = false,
  onTrackEnded,
  onDurationDetected,
  onPlayerErrorChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const loadedTrackIdRef = useRef<string | null>(null);
  const endedReportedKeyRef = useRef<string | null>(null);
  const lastStartedAtRef = useRef<number>(room.startedAt);
  const roomRef = useRef(room);
  const clockOffsetRef = useRef(clockOffset);
  const isHostRef = useRef(isHost);
  const callbacksRef = useRef({ onTrackEnded, onDurationDetected, onPlayerErrorChange });

  roomRef.current = room;
  clockOffsetRef.current = clockOffset;
  isHostRef.current = isHost;
  callbacksRef.current = { onTrackEnded, onDurationDetected, onPlayerErrorChange };

  const [playerReady, setPlayerReady] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(() => computeExpectedPositionMs(room, clockOffset));
  const [playerError, setPlayerError] = useState<string | null>(null);

  const track = room.currentTrack;
  const trackId = track?.trackId ?? null;

  const emitEndedOnce = (endedTrackId: string, startedAt: number) => {
    const endKey = `${endedTrackId}:${startedAt}`;
    if (endedReportedKeyRef.current === endKey) return;
    endedReportedKeyRef.current = endKey;
    callbacksRef.current.onTrackEnded(endedTrackId);
  };

  const setPlayerErrorSynced = (msg: string | null) => {
    setPlayerError(msg);
    callbacksRef.current.onPlayerErrorChange?.(msg);
  };

  useEffect(() => {
    if (!isTunedIn || !trackId || !containerRef.current) {
      try { playerRef.current?.destroy?.(); } catch { /* ignore */ }
      playerRef.current = null;
      loadedTrackIdRef.current = null;
      endedReportedKeyRef.current = null;
      setPlayerReady(false);
      setElapsedMs(0);
      setPlayerErrorSynced(null);
      return;
    }
    let cancelled = false;
    setPlayerErrorSynced(null);

    const mountPlayer = async () => {
      try {
        const YT = await loadYouTubeIframeApi();
        if (cancelled || !containerRef.current) return;

        if (!playerRef.current) {
          loadedTrackIdRef.current = trackId;
          lastStartedAtRef.current = roomRef.current.startedAt;
          const startSec = Math.floor(computeExpectedPositionMs(roomRef.current, clockOffsetRef.current) / 1000);
          playerRef.current = new YT.Player(containerRef.current, {
            videoId: trackId,
            host: 'https://www.youtube.com',
            width: '100%',
            height: '100%',
            playerVars: {
              autoplay: roomRef.current.status === 'playing' ? 1 : 0,
              enablejsapi: 1,
              controls: 0,
              disablekb: 1,
              modestbranding: 1,
              rel: 0,
              playsinline: 1,
              start: startSec,
              ...(typeof window !== 'undefined' && window.location?.origin
                ? { origin: window.location.origin }
                : {}),
            },
            events: {
              onReady: ({ target }) => {
                if (cancelled) return;
                setPlayerReady(true);
                if (isMuted) target.mute?.();
                else target.unMute?.();
                target.setVolume?.(volume);
                const expectedSec = computeExpectedPositionMs(roomRef.current, clockOffsetRef.current) / 1000;
                if (expectedSec > 1) target.seekTo?.(expectedSec, true);
                if (roomRef.current.status === 'playing') target.playVideo?.();
                else target.pauseVideo?.();

                const durSec = target.getDuration?.() ?? 0;
                const activeTrack = roomRef.current.currentTrack;
                if (isHostRef.current && activeTrack && activeTrack.durationMs === 0 && durSec > 0) {
                  callbacksRef.current.onDurationDetected(activeTrack.trackId, Math.round(durSec * 1000));
                }
              },
              onStateChange: ({ target, data }) => {
                if (cancelled) return;
                const activeTrack = roomRef.current.currentTrack;
                if (data === YT.PlayerState.PLAYING && isHostRef.current && activeTrack && activeTrack.durationMs === 0) {
                  const durSec = target.getDuration?.() ?? 0;
                  if (durSec > 0) callbacksRef.current.onDurationDetected(activeTrack.trackId, Math.round(durSec * 1000));
                }
                if (data === YT.PlayerState.ENDED && isHostRef.current && activeTrack) {
                  emitEndedOnce(activeTrack.trackId, roomRef.current.startedAt);
                }
              },
              onError: () => {
                if (!cancelled) setPlayerErrorSynced('No se pudo cargar este video de YouTube.');
              },
            },
          });
          return;
        }

        if (loadedTrackIdRef.current !== trackId) {
          loadedTrackIdRef.current = trackId;
          endedReportedKeyRef.current = null;
          lastStartedAtRef.current = roomRef.current.startedAt;
          const startSeconds = computeExpectedPositionMs(roomRef.current, clockOffsetRef.current) / 1000;
          if (roomRef.current.status === 'playing') {
            playerRef.current.loadVideoById?.({ videoId: trackId, startSeconds });
          } else {
            playerRef.current.cueVideoById?.({ videoId: trackId, startSeconds });
          }
        }
      } catch {
        if (!cancelled) setPlayerErrorSynced('No se pudo inicializar el reproductor de YouTube.');
      }
    };

    void mountPlayer();
    return () => { cancelled = true; };
  }, [isTunedIn, trackId]);

  useEffect(() => {
    return () => {
      try { playerRef.current?.destroy?.(); } catch { /* ignore */ }
      playerRef.current = null;
      loadedTrackIdRef.current = null;
      endedReportedKeyRef.current = null;
      setPlayerReady(false);
    };
  }, []);

  useEffect(() => {
    if (!playerReady || !playerRef.current) return;
    if (isMuted) playerRef.current.mute?.();
    else {
      playerRef.current.unMute?.();
      playerRef.current.setVolume?.(volume);
    }
  }, [playerReady, isMuted, volume]);

  useEffect(() => {
    if (!playerReady || !playerRef.current || !track) return;
    const expectedMs = computeExpectedPositionMs(room, clockOffset);
    setElapsedMs(expectedMs);

    const restartedSameTrack = hasTrackPlaybackRestarted(
      loadedTrackIdRef.current,
      track.trackId,
      lastStartedAtRef.current,
      room.startedAt
    );
    lastStartedAtRef.current = room.startedAt;

    if (restartedSameTrack && room.status === 'playing') {
      endedReportedKeyRef.current = null;
      playerRef.current.seekTo?.(expectedMs / 1000, true);
      playerRef.current.playVideo?.();
      return;
    }

    const playerState = playerRef.current.getPlayerState?.();
    if (room.status === 'playing') {
      if (shouldSkipDriftSeek(playerState, expectedMs, track.durationMs)) return;
      playerRef.current.playVideo?.();
      const actualMs = (playerRef.current.getCurrentTime?.() ?? expectedMs / 1000) * 1000;
      if (shouldCorrectDrift(actualMs, expectedMs, RADIO_DRIFT_THRESHOLD_MS)) {
        playerRef.current.seekTo?.(expectedMs / 1000, true);
      }
    } else {
      playerRef.current.pauseVideo?.();
      playerRef.current.seekTo?.(expectedMs / 1000, true);
    }
  }, [playerReady, room.status, room.startedAt, room.pausedAtMs, track?.trackId, clockOffset]);

  useEffect(() => {
    if (!isTunedIn || !track) return;
    const timer = window.setInterval(() => {
      const expectedMs = computeExpectedPositionMs(roomRef.current, clockOffsetRef.current);
      setElapsedMs(expectedMs);

      const player = playerRef.current;
      const activeTrack = roomRef.current.currentTrack;
      if (!playerReady || !player || roomRef.current.status !== 'playing') return;

      const playerState = player.getPlayerState?.();
      if (playerState === 0) {
        if (isHostRef.current && activeTrack) {
          emitEndedOnce(activeTrack.trackId, roomRef.current.startedAt);
        }
        return;
      }

      if (shouldSkipDriftSeek(playerState, expectedMs, activeTrack?.durationMs ?? 0)) {
        return;
      }

      const actualSec = player.getCurrentTime?.();
      if (typeof actualSec === 'number' && Number.isFinite(actualSec)) {
        if (shouldCorrectDrift(actualSec * 1000, expectedMs, RADIO_DRIFT_THRESHOLD_MS)) {
          player.seekTo?.(expectedMs / 1000, true);
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isTunedIn, playerReady, track?.trackId]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      if (!isTunedIn || !track) {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
        return;
      }
      if (typeof MediaMetadata !== 'undefined') {
        const artworkSrc = track.thumbnailUrl || `https://i.ytimg.com/vi/${track.trackId}/hqdefault.jpg`;
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title,
          artist: track.authorName || room.title,
          album: `Radio Oomfy · ${room.title}`,
          artwork: artworkSrc ? [{ src: artworkSrc, sizes: '480x360', type: 'image/jpeg' }] : [],
        });
      }
      navigator.mediaSession.playbackState = room.status === 'playing' ? 'playing' : 'paused';
    } catch {
      /* ignore unsupported MediaSession operations */
    }
  }, [isTunedIn, room.title, room.status, track?.trackId, track?.title, track?.authorName, track?.thumbnailUrl]);

  if (!isTunedIn) return null;

  if (headless) {
    return (
      <div
        data-testid="youtube-radio-player-engine"
        aria-hidden="true"
        className="fixed bottom-0 right-0 w-[200px] h-[112px] opacity-[0.001] pointer-events-none -z-10 overflow-hidden"
      >
        <div ref={containerRef} className="w-full h-full" />
      </div>
    );
  }

  const durationMs = track?.durationMs ?? 0;
  const maxVal = durationMs > 0 ? Math.max(1, Math.round(durationMs / 1000)) : 1;
  const curVal = durationMs > 0 ? Math.min(maxVal, Math.round(elapsedMs / 1000)) : 0;

  return (
    <div className="flex flex-col gap-1.5" data-testid="youtube-radio-player">
      {track ? (
        <>
          <div className="relative w-full aspect-video bg-black border border-dark-border overflow-hidden">
            <div ref={containerRef} className="w-full h-full" />
            {playerError && (
              <p className="absolute inset-0 flex items-center justify-center bg-black/85 p-2 text-center text-[11px] text-red-400">
                {playerError}
              </p>
            )}
          </div>
          <progress
            className="oomfy-radio-progress w-full h-1.5"
            value={curVal}
            max={maxVal}
            aria-label="Progreso de la canción actual"
          />
          <div className="flex items-center justify-between text-[10px] text-dark-muted font-mono">
            <span>{formatRadioTime(elapsedMs)}</span>
            <span>{durationMs > 0 ? formatRadioTime(durationMs) : 'EN VIVO'}</span>
          </div>
        </>
      ) : (
        <p className="px-2 py-3 text-center text-[11px] text-dark-muted border border-dashed border-dark-border font-sans">
          {isHost ? 'Agrega un enlace de YouTube en la cola para comenzar.' : 'Esperando que el anfitrión ponga una canción...'}
        </p>
      )}
    </div>
  );
};
