import { RadioTrack } from '@oomfy/shared';

export interface PlaylistSnapshot {
  currentTrack: RadioTrack | null;
  queue: RadioTrack[];
  history: RadioTrack[];
  isLoopEnabled: boolean;
}

export interface PlaylistTransitionResult {
  currentTrack: RadioTrack | null;
  queue: RadioTrack[];
  history: RadioTrack[];
  status: 'playing' | 'paused';
  restartedCurrent: boolean;
}

export function computeNextTrackTransition(state: PlaylistSnapshot): PlaylistTransitionResult {
  const nextHistory = state.currentTrack ? [...state.history, state.currentTrack] : [...state.history];
  if (state.queue.length > 0) {
    return {
      currentTrack: state.queue[0],
      queue: state.queue.slice(1),
      history: nextHistory,
      status: 'playing',
      restartedCurrent: false,
    };
  }

  if (state.isLoopEnabled) {
    const cycle = state.currentTrack ? [...state.history, state.currentTrack] : [...state.history];
    if (cycle.length === 0) {
      return { currentTrack: null, queue: [], history: [], status: 'paused', restartedCurrent: false };
    }
    const nextTrack = cycle[0];
    return {
      currentTrack: nextTrack,
      queue: cycle.slice(1),
      history: [],
      status: 'playing',
      restartedCurrent: Boolean(state.currentTrack && nextTrack.id === state.currentTrack.id),
    };
  }

  return {
    currentTrack: null,
    queue: [],
    history: nextHistory,
    status: 'paused',
    restartedCurrent: false,
  };
}

export function computePreviousTrackTransition(
  state: PlaylistSnapshot & { elapsedMs?: number }
): PlaylistTransitionResult {
  if (state.history.length > 0) {
    const prevTrack = state.history[state.history.length - 1];
    const nextHistory = state.history.slice(0, -1);
    const nextQueue = state.currentTrack ? [state.currentTrack, ...state.queue] : [...state.queue];
    return {
      currentTrack: prevTrack,
      queue: nextQueue,
      history: nextHistory,
      status: 'playing',
      restartedCurrent: false,
    };
  }

  if (state.isLoopEnabled && state.queue.length > 0) {
    const prevTrack = state.queue[state.queue.length - 1];
    const remainingQueue = state.queue.slice(0, -1);
    const nextQueue = state.currentTrack ? [state.currentTrack, ...remainingQueue] : remainingQueue;
    return {
      currentTrack: prevTrack,
      queue: nextQueue,
      history: [],
      status: 'playing',
      restartedCurrent: false,
    };
  }

  if (state.currentTrack) {
    return {
      currentTrack: state.currentTrack,
      queue: [...state.queue],
      history: [...state.history],
      status: 'playing',
      restartedCurrent: true,
    };
  }

  return {
    currentTrack: null,
    queue: [...state.queue],
    history: [...state.history],
    status: 'paused',
    restartedCurrent: false,
  };
}
