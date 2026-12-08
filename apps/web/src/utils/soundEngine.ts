const CHAT_MSG_THROTTLE_MS = 1200;
const NUDGE_THROTTLE_MS = 1000;

class SoundEngineImpl {
  private ctx: AudioContext | null = null;
  private unlockAttached = false;
  private lastChatMsgAt = 0;
  private lastNudgeAt = 0;

  private getAudioContextCtor(): (new () => AudioContext) | null {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as {
      AudioContext?: new () => AudioContext;
      webkitAudioContext?: new () => AudioContext;
    };
    return win.AudioContext || win.webkitAudioContext || null;
  }

  private ensureContext(): AudioContext | null {
    const Ctor = this.getAudioContextCtor();
    if (!Ctor) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public attachGestureUnlock(): void {
    if (typeof window === 'undefined' || this.unlockAttached) return;
    this.unlockAttached = true;
    const unlock = () => {
      this.ensureContext();
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
  }

  private normalizeVolume(volume: number): number {
    if (!Number.isFinite(volume)) return 0.7;
    return Math.min(1, Math.max(0.05, volume));
  }

  public playChatMessage(volume = 0.7, bypassThrottle = false): boolean {
    const now = Date.now();
    if (!bypassThrottle && now - this.lastChatMsgAt < CHAT_MSG_THROTTLE_MS) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    this.lastChatMsgAt = now;

    try {
      const vol = this.normalizeVolume(volume) * 0.22;
      const t = ctx.currentTime;
      const notes = [
        { freq: 659.25, start: 0, dur: 0.095 }, // E5
        { freq: 880.0, start: 0.095, dur: 0.165 }, // A5
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const harmonic = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, t + n.start);
        harmonic.type = 'sine';
        harmonic.frequency.setValueAtTime(n.freq * 2, t + n.start);

        gain.gain.setValueAtTime(0.0001, t + n.start);
        gain.gain.exponentialRampToValueAtTime(vol, t + n.start + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + n.start + n.dur);

        osc.connect(gain);
        harmonic.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t + n.start);
        harmonic.start(t + n.start);
        osc.stop(t + n.start + n.dur + 0.01);
        harmonic.stop(t + n.start + n.dur + 0.01);
      }
      return true;
    } catch {
      return false;
    }
  }

  public playNudge(volume = 0.7, bypassThrottle = false): boolean {
    const now = Date.now();
    if (!bypassThrottle && now - this.lastNudgeAt < NUDGE_THROTTLE_MS) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    this.lastNudgeAt = now;

    try {
      const vol = this.normalizeVolume(volume) * 0.28;
      const t = ctx.currentTime;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(920, t);
      filter.connect(ctx.destination);

      const pulses = [0, 0.16, 0.32];
      for (const offset of pulses) {
        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const gain = ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(175, t + offset);
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(28, t + offset);
        lfoGain.gain.setValueAtTime(32, t + offset);

        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);

        gain.gain.setValueAtTime(0.0001, t + offset);
        gain.gain.exponentialRampToValueAtTime(vol, t + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.13);

        osc.connect(gain);
        gain.connect(filter);
        osc.start(t + offset);
        lfo.start(t + offset);
        osc.stop(t + offset + 0.14);
        lfo.stop(t + offset + 0.14);
      }
      return true;
    } catch {
      return false;
    }
  }

  public resetForTests(): void {
    this.lastChatMsgAt = 0;
    this.lastNudgeAt = 0;
    this.unlockAttached = false;
    if (this.ctx && typeof this.ctx.close === 'function' && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }
}

export const SoundEngine = new SoundEngineImpl();
