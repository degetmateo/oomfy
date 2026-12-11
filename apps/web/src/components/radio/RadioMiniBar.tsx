import React, { useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { GripVertical, LogOut, Pause, Play, Radio, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { useDraggableFloatingPosition } from '../../hooks/useDraggableFloatingPosition.js';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import { useRadioActions } from '../../hooks/useRadioController.js';
import { useRadioStore } from '../../stores/radioStore.js';
import { useUIStore } from '../../stores/uiStore.js';

export const RadioMiniBar: React.FC = () => {
  const currentRoom = useRadioStore((s) => s.currentRoom);
  const isTunedIn = useRadioStore((s) => s.isTunedIn);
  const isMuted = useRadioStore((s) => s.isMuted);
  const setMuted = useRadioStore((s) => s.setMuted);
  const isMobileChatRoomOpen = useUIStore((s) => s.isMobileChatRoomOpen);
  const location = useLocation();
  const isDesktop = useMediaQuery('(min-width: 1024px)', true);
  const { isHost, leaveRoom, play, pause, skip } = useRadioActions();

  const barRef = useRef<HTMLDivElement | null>(null);
  const { position, isDragging, onPointerDown, onHandleKeyDown, consumeDragClick } =
    useDraggableFloatingPosition(barRef);

  if (!isTunedIn || !currentRoom) return null;
  if (location.pathname.startsWith('/radio')) return null;
  if (isDesktop && !location.pathname.startsWith('/chats')) return null;
  if (!isDesktop && isMobileChatRoomOpen) return null;

  const isPlaying = currentRoom.status === 'playing';
  const hasTrack = Boolean(currentRoom.currentTrack);

  return (
    <div
      ref={barRef}
      data-testid="radio-mini-bar"
      role="region"
      aria-label="Radio en reproducción"
      onPointerDown={onPointerDown}
      style={{ transform: `translate3d(${position.x}px, ${position.y}px, 0)` }}
      className={`fixed top-0 left-0 z-40 w-[min(19rem,calc(100vw-1rem))] mobile-keyboard-hide touch-none select-none bg-dark-bg/95 backdrop-blur border border-brand-500/60 shadow-pixel px-2 py-2 flex items-center gap-1.5 font-mono will-change-transform ${
        isDragging ? 'cursor-grabbing ring-1 ring-brand-400' : ''
      }`}
    >
      <button
        type="button"
        data-radio-drag-handle="true"
        data-testid="radio-mini-bar-drag-handle"
        onKeyDown={onHandleKeyDown}
        aria-label="Mover reproductor flotante"
        title="Arrastra para mover el reproductor"
        className={`p-1 text-dark-muted hover:text-white flex-shrink-0 ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <GripVertical className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      <Link
        to="/radio"
        draggable={false}
        onClick={(e) => {
          if (consumeDragClick()) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className="flex items-center gap-2 min-w-0 flex-1 group"
      >
        <Radio
          className={`w-4 h-4 flex-shrink-0 text-brand-400 ${isPlaying ? 'animate-pulse' : ''}`}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-white truncate group-hover:text-brand-400 transition-colors">
            {currentRoom.title}
          </p>
          <p className="text-[10px] text-brand-400 truncate">
            {currentRoom.currentTrack ? `♪ ${currentRoom.currentTrack.title}` : 'Sin pista activa'}
          </p>
        </div>
      </Link>

      <div className="flex items-center gap-1 flex-shrink-0">
        <button
          type="button"
          onClick={() => setMuted(!isMuted)}
          aria-label={isMuted ? 'Activar sonido' : 'Silenciar radio'}
          title={isMuted ? 'Activar sonido' : 'Silenciar radio'}
          className="p-1.5 border border-dark-border text-dark-muted hover:text-white"
        >
          {isMuted ? (
            <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>

        {isHost ? (
          <>
            <button
              type="button"
              disabled={!hasTrack}
              onClick={() => {
                void (isPlaying ? pause() : play()).catch(() => {});
              }}
              aria-label={isPlaying ? 'Pausar radio' : 'Reproducir radio'}
              title={isPlaying ? 'Pausar' : 'Reproducir'}
              className="p-1.5 border border-brand-500 bg-brand-500 text-black hover:bg-brand-400 disabled:opacity-40"
            >
              {isPlaying ? (
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              disabled={!hasTrack}
              onClick={() => {
                void skip().catch(() => {});
              }}
              aria-label="Siguiente canción"
              title="Siguiente canción"
              className="p-1.5 border border-dark-border text-dark-text hover:text-white disabled:opacity-40"
            >
              <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={leaveRoom}
            aria-label="Salir de la radio"
            title="Salir de la radio"
            className="p-1.5 border border-dark-border text-dark-muted hover:text-white"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
};
