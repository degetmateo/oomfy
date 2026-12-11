import { describe, it, expect } from 'vitest';
import { RadioTrack } from '@oomfy/shared';
import {
  computeNextTrackTransition,
  computePreviousTrackTransition,
} from '../src/services/radio/RadioPlaylistEngine.js';

const mkTrack = (n: number): RadioTrack => ({
  id: `item-${n}`,
  trackId: `yttrack000${n}`,
  provider: 'youtube',
  title: `Track ${n}`,
  durationMs: 120000,
  addedBy: 'u1',
  addedByUsername: 'host',
  addedAt: n * 1000,
});

describe('RadioPlaylistEngine', () => {
  it('advances to next queued track and pushes finished track into history', () => {
    const t1 = mkTrack(1);
    const t2 = mkTrack(2);
    const result = computeNextTrackTransition({
      currentTrack: t1,
      queue: [t2],
      history: [],
      isLoopEnabled: false,
    });
    expect(result.currentTrack).toEqual(t2);
    expect(result.queue).toEqual([]);
    expect(result.history).toEqual([t1]);
    expect(result.status).toBe('playing');
    expect(result.restartedCurrent).toBe(false);
  });

  it('pauses with currentTrack: null on final track when loop is disabled', () => {
    const t1 = mkTrack(1);
    const result = computeNextTrackTransition({
      currentTrack: t1,
      queue: [],
      history: [],
      isLoopEnabled: false,
    });
    expect(result.currentTrack).toBeNull();
    expect(result.queue).toEqual([]);
    expect(result.history).toEqual([t1]);
    expect(result.status).toBe('paused');
  });

  it('loops multi-track playlist indefinitely when queue empties and isLoopEnabled is true', () => {
    const t1 = mkTrack(1);
    const t2 = mkTrack(2);
    const t3 = mkTrack(3);
    const result = computeNextTrackTransition({
      currentTrack: t3,
      queue: [],
      history: [t1, t2],
      isLoopEnabled: true,
    });
    expect(result.currentTrack).toEqual(t1);
    expect(result.queue).toEqual([t2, t3]);
    expect(result.history).toEqual([]);
    expect(result.status).toBe('playing');
    expect(result.restartedCurrent).toBe(false);
  });

  it('restarts single track (restartedCurrent: true) when queue & history are empty and isLoopEnabled is true', () => {
    const t1 = mkTrack(1);
    const result = computeNextTrackTransition({
      currentTrack: t1,
      queue: [],
      history: [],
      isLoopEnabled: true,
    });
    expect(result.currentTrack).toEqual(t1);
    expect(result.queue).toEqual([]);
    expect(result.history).toEqual([]);
    expect(result.status).toBe('playing');
    expect(result.restartedCurrent).toBe(true);
  });

  it('previous restores track from history pushing current back to queue front, or wraps around in loop mode when history is empty', () => {
    const t1 = mkTrack(1);
    const t2 = mkTrack(2);
    const t3 = mkTrack(3);

    const fromHistory = computePreviousTrackTransition({
      currentTrack: t2,
      queue: [t3],
      history: [t1],
      isLoopEnabled: false,
      elapsedMs: 12000,
    });
    expect(fromHistory.currentTrack).toEqual(t1);
    expect(fromHistory.queue).toEqual([t2, t3]);
    expect(fromHistory.history).toEqual([]);
    expect(fromHistory.restartedCurrent).toBe(false);

    const fromLoopWrap = computePreviousTrackTransition({
      currentTrack: t1,
      queue: [t2, t3],
      history: [],
      isLoopEnabled: true,
      elapsedMs: 3000,
    });
    expect(fromLoopWrap.currentTrack).toEqual(t3);
    expect(fromLoopWrap.queue).toEqual([t1, t2]);
    expect(fromLoopWrap.history).toEqual([]);

    const restartOnly = computePreviousTrackTransition({
      currentTrack: t1,
      queue: [],
      history: [],
      isLoopEnabled: false,
      elapsedMs: 18000,
    });
    expect(restartOnly.currentTrack).toEqual(t1);
    expect(restartOnly.restartedCurrent).toBe(true);
  });
});
