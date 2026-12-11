import React, { useEffect } from 'react';
import { useRadioActions, useRadioSyncLifecycle } from '../../hooks/useRadioController.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useRadioStore } from '../../stores/radioStore.js';
import { loadYouTubeIframeApi } from '../../utils/youtubeIframeLoader.js';
import { RadioCreateModal } from './RadioCreateModal.js';
import { RadioMiniBar } from './RadioMiniBar.js';
import { RadioRuntimeContext } from './RadioRuntimeContext.js';
import { YouTubeRadioPlayer } from './YouTubeRadioPlayer.js';

export const RadioRuntimeHost: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const currentUser = useAuthStore((s) => s.user);
  const activeAuth = Boolean(isAuthenticated && currentUser?.id);

  const currentRoom = useRadioStore((s) => s.currentRoom);
  const clockOffset = useRadioStore((s) => s.clockOffset);
  const isTunedIn = useRadioStore((s) => s.isTunedIn);
  const isMuted = useRadioStore((s) => s.isMuted);
  const volume = useRadioStore((s) => s.volume);
  const isCreateModalOpen = useRadioStore((s) => s.isCreateModalOpen);
  const setCreateModalOpen = useRadioStore((s) => s.setCreateModalOpen);
  const setPlayerError = useRadioStore((s) => s.setPlayerError);

  useRadioSyncLifecycle(activeAuth);
  const { isHost, createRoom, reportTrackEnded, reportDuration } = useRadioActions();

  useEffect(() => {
    if (!activeAuth || import.meta.env.MODE === 'test') return;
    loadYouTubeIframeApi().catch(() => {});
  }, [activeAuth]);

  return (
    <RadioRuntimeContext.Provider value={{ hasRuntimeHost: true }}>
      {children}
      {activeAuth && (
        <>
          {isTunedIn && currentRoom && (
            <YouTubeRadioPlayer
              headless
              room={currentRoom}
              clockOffset={clockOffset}
              isTunedIn={isTunedIn}
              isHost={isHost}
              isMuted={isMuted}
              volume={volume}
              onTrackEnded={reportTrackEnded}
              onDurationDetected={reportDuration}
              onPlayerErrorChange={setPlayerError}
            />
          )}
          <RadioMiniBar />
          <RadioCreateModal
            isOpen={isCreateModalOpen}
            onClose={() => setCreateModalOpen(false)}
            onCreate={createRoom}
          />
        </>
      )}
    </RadioRuntimeContext.Provider>
  );
};
