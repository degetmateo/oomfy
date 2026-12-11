import React from 'react';
import { Pause, Play, Power, Repeat, SkipBack, SkipForward } from 'lucide-react';
import { RadioRoomStatus } from '@oomfy/shared';

export interface RadioHostControlsProps {
  status: RadioRoomStatus;
  isLoopEnabled: boolean;
  hasCurrentTrack: boolean;
  historyCount: number;
  onPrevious: () => void;
  onTogglePlay: () => void;
  onSkip: () => void;
  onToggleLoop: () => void;
  onEndRoom: () => void;
}

export const RadioHostControls: React.FC<RadioHostControlsProps> = ({
  status,
  isLoopEnabled,
  hasCurrentTrack,
  historyCount,
  onPrevious,
  onTogglePlay,
  onSkip,
  onToggleLoop,
  onEndRoom,
}) => (
  <div className="flex items-center gap-1">
    <button
      type="button"
      onClick={onPrevious}
      disabled={!hasCurrentTrack && historyCount === 0}
      aria-label="Canción anterior"
      title="Canción anterior"
      className="p-1.5 border border-dark-border text-white hover:border-brand-500 disabled:opacity-40"
    >
      <SkipBack className="w-3.5 h-3.5" aria-hidden="true" />
    </button>

    <button
      type="button"
      onClick={onTogglePlay}
      aria-label={status === 'playing' ? 'Pausar radio' : 'Reproducir radio'}
      title={status === 'playing' ? 'Pausar' : 'Reproducir'}
      className="p-1.5 bg-brand-500 text-black hover:bg-brand-400"
    >
      {status === 'playing' ? (
        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
      ) : (
        <Play className="w-3.5 h-3.5" aria-hidden="true" />
      )}
    </button>

    <button
      type="button"
      onClick={onSkip}
      aria-label="Siguiente canción"
      title="Siguiente canción"
      className="p-1.5 border border-dark-border text-white hover:border-brand-500"
    >
      <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
    </button>

    <button
      type="button"
      onClick={onToggleLoop}
      aria-label={isLoopEnabled ? 'Desactivar bucle' : 'Activar bucle'}
      title={isLoopEnabled ? 'Bucle activado' : 'Activar bucle'}
      aria-pressed={isLoopEnabled}
      className={`p-1.5 border transition-colors ${
        isLoopEnabled
          ? 'border-brand-500 bg-brand-500/20 text-brand-400'
          : 'border-dark-border text-dark-muted hover:text-white hover:border-brand-500'
      }`}
    >
      <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
    </button>

    <button
      type="button"
      onClick={onEndRoom}
      aria-label="Finalizar radio"
      title="Finalizar radio"
      className="p-1.5 border border-red-500/60 text-red-400 hover:bg-red-500/20"
    >
      <Power className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  </div>
);
