import { RadioRoomState, RadioRoomSummary } from '@oomfy/shared';

export const RADIO_DRIFT_THRESHOLD_MS = 2000;
const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function computeClockOffset(serverTime: number, clientNow = Date.now()): number {
  if (!Number.isFinite(serverTime) || serverTime <= 0) return 0;
  return Math.round(serverTime - clientNow);
}

export function computeExpectedPositionMs(
  room: Pick<RadioRoomState | RadioRoomSummary, 'status' | 'currentTrack' | 'startedAt' | 'pausedAtMs'> | null,
  clockOffset: number,
  clientNow = Date.now()
): number {
  if (!room || !room.currentTrack) return 0;
  const rawPos =
    room.status === 'playing'
      ? Math.max(0, clientNow + clockOffset - room.startedAt)
      : Math.max(0, room.pausedAtMs);
  if (room.currentTrack.durationMs > 0) {
    return Math.min(rawPos, room.currentTrack.durationMs);
  }
  return rawPos;
}

export function shouldCorrectDrift(
  actualPositionMs: number,
  expectedPositionMs: number,
  thresholdMs = RADIO_DRIFT_THRESHOLD_MS
): boolean {
  if (!Number.isFinite(actualPositionMs) || !Number.isFinite(expectedPositionMs)) return false;
  return Math.abs(actualPositionMs - expectedPositionMs) > thresholdMs;
}

export function parseYouTubeUrlOrId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  if (YOUTUBE_ID_RE.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    let candidate = '';
    if (host === 'youtu.be' || host === 'www.youtu.be') {
      candidate = u.pathname.replace(/^\/+/, '').split('/')[0] || '';
    } else if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
      if (u.pathname === '/watch') candidate = u.searchParams.get('v') || '';
      else candidate = u.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})(?:\/|$)/)?.[1] || '';
    }
    return YOUTUBE_ID_RE.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

export function formatRadioTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
}

export const RADIO_END_SEEK_GUARD_MS = 1500;

export function shouldSkipDriftSeek(
  playerState: number | undefined,
  expectedMs: number,
  durationMs: number
): boolean {
  if (playerState === 0) {
    return true;
  }
  if (durationMs > 0 && expectedMs >= durationMs - RADIO_END_SEEK_GUARD_MS) {
    return true;
  }
  return false;
}

export function hasTrackPlaybackRestarted(
  prevTrackId: string | null,
  nextTrackId: string | null,
  prevStartedAt: number,
  nextStartedAt: number
): boolean {
  return (
    prevTrackId !== null &&
    prevTrackId === nextTrackId &&
    nextStartedAt > 0 &&
    prevStartedAt !== nextStartedAt
  );
}
