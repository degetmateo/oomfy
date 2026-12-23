import React from 'react';
import { Headphones, LogOut, Plus, Radio, Volume2, VolumeX } from 'lucide-react';
import { useRadioActions, useRadioSyncLifecycle } from '../../hooks/useRadioController.js';
import { useRadioStore } from '../../stores/radioStore.js';
import { CollapsibleAsideBanner } from '../layout/CollapsibleAsideBanner.js';
import { RadioCreateModal } from './RadioCreateModal.js';
import { RadioHostControls } from './RadioHostControls.js';
import { RadioLivePanel } from './RadioLivePanel.js';
import { useRadioRuntimeContext } from './RadioRuntimeContext.js';
import { RadioTrackStage } from './RadioTrackStage.js';
import { YouTubeRadioPlayer } from './YouTubeRadioPlayer.js';

interface Props {
  variant: 'banner' | 'page';
  isActive?: boolean;
}

export const RadioWorkspace: React.FC<Props> = ({ variant, isActive = true }) => {
  const { hasRuntimeHost } = useRadioRuntimeContext();
  useRadioSyncLifecycle(!hasRuntimeHost);

  const {
    clockOffset,
    isMuted,
    volume,
    chatMessages,
    reactions,
    isCreateModalOpen,
    error,
    playerError,
    setMuted,
    setVolume,
    setCreateModalOpen,
  } = useRadioStore();

  const {
    activeRooms,
    currentRoom,
    isTunedIn,
    isHost,
    isLoading,
    isAuthenticated,
    createRoom,
    tuneIn,
    leaveRoom,
    endRoom,
    addTrack,
    removeTrack,
    play,
    pause,
    skip,
    previous,
    toggleLoop,
    sendChat,
    sendReaction,
    reportTrackEnded,
    reportDuration,
  } = useRadioActions();

  if (!isAuthenticated) return null;

  const isBanner = variant === 'banner';

  const bodyContent = (
    <>
      {error && (
        <p role="alert" className="px-3 pt-2 text-[11px] text-red-400 font-sans">
          {error}
        </p>
      )}

      {isTunedIn && currentRoom ? (
        <div className="p-3 flex flex-col gap-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">{currentRoom.title}</p>
              <p className="text-[10px] text-dark-muted truncate">
                Host @{currentRoom.hostUsername}
              </p>
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              {currentRoom.isLoopEnabled && (
                <span className="text-[9px] font-bold uppercase text-brand-400 px-1 py-0.5 border border-brand-500/40 bg-brand-500/10">
                  BUCLE
                </span>
              )}
              <span
                aria-live="polite"
                className="inline-flex items-center gap-1 text-[10px] font-bold text-brand-400 px-1.5 py-0.5 border border-brand-500/40 bg-brand-500/10"
              >
                <Headphones className="w-3 h-3" aria-hidden="true" />
                {currentRoom.listenerCount}
              </span>
            </div>
          </div>

          {currentRoom.currentTrack && (
            <p
              className="text-[11px] font-bold text-brand-400 truncate"
              title={currentRoom.currentTrack.title}
            >
              ♪ {currentRoom.currentTrack.title}
            </p>
          )}

          {hasRuntimeHost ? (
            <RadioTrackStage
              room={currentRoom}
              clockOffset={clockOffset}
              isHost={isHost}
              playerError={playerError}
              isActive={isActive}
            />
          ) : (
            <YouTubeRadioPlayer
              room={currentRoom}
              clockOffset={clockOffset}
              isTunedIn={isTunedIn}
              isHost={isHost}
              isMuted={isMuted}
              volume={volume}
              onTrackEnded={reportTrackEnded}
              onDurationDetected={reportDuration}
            />
          )}

          <div
            className={`flex ${
              isHost ? 'flex-col gap-2' : 'items-center justify-between gap-2'
            } pt-1`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <button
                  type="button"
                  onClick={() => setMuted(!isMuted)}
                  aria-label={isMuted ? 'Activar sonido' : 'Silenciar radio'}
                  className="p-1 border border-dark-border text-dark-muted hover:text-white"
                >
                  {isMuted ? (
                    <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={isMuted ? 0 : volume}
                  aria-label="Volumen de la radio"
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setMuted(v === 0);
                    setVolume(v);
                  }}
                  className="w-24 accent-brand-500 cursor-pointer"
                />
              </div>
              {!isHost && (
                <button
                  type="button"
                  onClick={leaveRoom}
                  aria-label="Salir de la radio"
                  className="px-2 py-1 border border-dark-border text-[10px] font-bold uppercase text-dark-muted hover:text-white flex items-center gap-1"
                >
                  <LogOut className="w-3 h-3" aria-hidden="true" />
                  <span>Salir</span>
                </button>
              )}
            </div>

            {isHost && (
              <div className="flex items-center justify-end">
                <RadioHostControls
                  status={currentRoom.status}
                  isLoopEnabled={Boolean(currentRoom.isLoopEnabled)}
                  hasCurrentTrack={Boolean(currentRoom.currentTrack)}
                  historyCount={currentRoom.historyCount ?? 0}
                  onPrevious={() => {
                    void previous().catch(() => {});
                  }}
                  onTogglePlay={() => {
                    void (currentRoom.status === 'playing' ? pause() : play()).catch(() => {});
                  }}
                  onSkip={() => {
                    void skip().catch(() => {});
                  }}
                  onToggleLoop={() => {
                    void toggleLoop().catch(() => {});
                  }}
                  onEndRoom={() => {
                    void endRoom().catch(() => {});
                  }}
                />
              </div>
            )}
          </div>

          <RadioLivePanel
            queue={currentRoom.queue}
            isHost={isHost}
            isAuthenticated={isAuthenticated}
            chatMessages={chatMessages}
            reactions={reactions}
            onAddTrack={addTrack}
            onRemoveTrack={removeTrack}
            onSendChat={sendChat}
            onSendReaction={sendReaction}
          />
        </div>
      ) : isLoading && activeRooms.length === 0 ? (
        <p className="px-3 py-2.5 text-[11px] text-dark-muted font-sans">
          Buscando radios en vivo...
        </p>
      ) : activeRooms.length === 0 ? (
        <div className="px-3 py-3 flex items-center justify-between gap-3">
          <p className="text-[11px] text-dark-muted font-sans leading-relaxed">
            No hay radios transmitiendo ahora. ¡Crea una!
          </p>
          {!isBanner && (
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold uppercase bg-brand-500 text-black hover:bg-brand-400 pixel-button flex-shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Crear radio</span>
            </button>
          )}
        </div>
      ) : (
        <ul
          role="list"
          className={`divide-y divide-dark-border/60 ${isBanner ? 'max-h-60 overflow-y-auto' : ''}`}
        >
          {activeRooms.map((r, idx) => (
            <li
              key={r.roomId || `radio-${idx}`}
              className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-dark-card transition-colors"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white truncate leading-tight">{r.title}</p>
                <p className="text-[10px] text-dark-muted truncate">
                  @{r.hostUsername} · {r.listenerCount} oyentes
                </p>
                {r.currentTrack && (
                  <p className="text-[10px] text-brand-400 truncate mt-0.5">
                    ♪ {r.currentTrack.title}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void tuneIn(r.roomId)}
                className="px-2 py-1 text-[10px] font-bold uppercase bg-brand-500 text-black hover:bg-brand-400 pixel-button flex-shrink-0"
              >
                Sintonizar
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );

  const createModal = !hasRuntimeHost ? (
    <RadioCreateModal
      isOpen={isCreateModalOpen}
      onClose={() => setCreateModalOpen(false)}
      onCreate={createRoom}
    />
  ) : null;

  if (isBanner) {
    return (
      <>
        <CollapsibleAsideBanner
          storageKey="radio-oomfy"
          title="Radio Oomfy"
          ariaLabel="Radio Oomfy"
          icon={
            <Radio
              className={`w-3.5 h-3.5 flex-shrink-0 ${
                currentRoom || activeRooms.length > 0 ? 'text-brand-400' : 'text-dark-muted'
              }`}
              aria-hidden="true"
            />
          }
          headerMeta={
            <span className="text-[10px] font-bold text-brand-400 px-1.5 py-0.5 border border-brand-500/40 bg-brand-500/10">
              {activeRooms.length}
            </span>
          }
          headerAction={
            !currentRoom ? (
              <button
                type="button"
                onClick={() => setCreateModalOpen(true)}
                className="flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold uppercase bg-brand-500 text-black hover:bg-brand-400 pixel-button"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                <span>Crear</span>
              </button>
            ) : undefined
          }
        >
          {bodyContent}
        </CollapsibleAsideBanner>
        {createModal}
      </>
    );
  }

  return (
    <section
      aria-label="Radio Oomfy"
      className="flex flex-col border border-dark-border bg-dark-card/40"
    >
      {bodyContent}
      {createModal}
    </section>
  );
};
