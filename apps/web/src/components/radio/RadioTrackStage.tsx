import React, { useEffect, useRef, useState } from 'react';
import { RadioRoomState } from '@oomfy/shared';
import { CachedMediaImage } from '../common/CachedMediaImage.js';
import { computeExpectedPositionMs, formatRadioTime } from '../../utils/radioSyncMath.js';

interface Props {
  room: RadioRoomState;
  clockOffset: number;
  isHost: boolean;
  playerError: string | null;
  isActive?: boolean;
}

export const RadioTrackStage: React.FC<Props> = ({
  room,
  clockOffset,
  isHost,
  playerError,
  isActive = true,
}) => {
  const roomRef = useRef(room);
  const clockOffsetRef = useRef(clockOffset);
  roomRef.current = room;
  clockOffsetRef.current = clockOffset;

  const [elapsedMs, setElapsedMs] = useState(() => computeExpectedPositionMs(room, clockOffset));
  const track = room.currentTrack;

  useEffect(() => {
    setElapsedMs(computeExpectedPositionMs(roomRef.current, clockOffsetRef.current));
  }, [room.status, room.startedAt, room.pausedAtMs, track?.trackId, clockOffset]);

  useEffect(() => {
    if (!track || !isActive) return;
    const timer = window.setInterval(() => {
      setElapsedMs(computeExpectedPositionMs(roomRef.current, clockOffsetRef.current));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [track?.trackId, isActive]);

  const durationMs = track?.durationMs ?? 0;
  const maxVal = durationMs > 0 ? Math.max(1, Math.round(durationMs / 1000)) : 1;
  const curVal = durationMs > 0 ? Math.min(maxVal, Math.round(elapsedMs / 1000)) : 0;
  const thumbUrl = track
    ? track.thumbnailUrl || `https://i.ytimg.com/vi/${track.trackId}/hqdefault.jpg`
    : '';

  return (
    <div className="flex flex-col gap-1.5" data-testid="radio-track-stage">
      {track ? (
        <>
          <div className="relative w-full aspect-video bg-black border border-dark-border overflow-hidden">
            <CachedMediaImage
              src={thumbUrl}
              alt=""
              errorVariant="compact"
              errorLabel="Error"
              allowRetry={false}
              wrapperClassName="relative w-full h-full overflow-hidden"
              className="w-full h-full object-cover opacity-80"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
            />
            <span
              className={`absolute top-2 left-2 px-1.5 py-0.5 text-[10px] font-bold uppercase border ${
                room.status === 'playing'
                  ? 'bg-brand-500 text-black border-brand-400'
                  : 'bg-dark-bg/90 text-dark-muted border-dark-border'
              }`}
            >
              {room.status === 'playing' ? 'EN VIVO' : 'PAUSADO'}
            </span>
            {track.authorName && (
              <p className="absolute bottom-2 left-2 right-2 text-[11px] font-sans text-white/90 truncate">
                {track.authorName}
              </p>
            )}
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
          {isHost
            ? 'Agrega un enlace de YouTube en la cola para comenzar.'
            : 'Esperando que el anfitrión ponga una canción...'}
        </p>
      )}
    </div>
  );
};
