const CHAT_MSG_THROTTLE_MS = 1200;
const NUDGE_THROTTLE_MS = 1000;
const UI_SELECT_THROTTLE_MS = 45;
const UI_HOVER_THROTTLE_MS = 70;
const KEY_TICK_THROTTLE_MS = 35;
const USER_ONLINE_THROTTLE_MS = 2500;

class SoundEngineImpl {
  private ctx: AudioContext | null = null;
  private unlockAttached = false;
  private lastChatMsgAt = 0;
  private lastNudgeAt = 0;
  private lastUiSelectAt = 0;
  private lastUiHoverAt = 0;
  private lastKeyTickAt = 0;
  private lastUserOnlineAt = 0;

  private getAudioContextCtor(): (new () => AudioContext) | null {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as {
      AudioContext?: new () => AudioContext;
      webkitAudioContext?: new () => AudioContext;
    };
    return win.AudioContext || win.webkitAudioContext || null;
  }

  private ensureContext(requireActivation = false): AudioContext | null {
    const Ctor = this.getAudioContextCtor();
    if (!Ctor) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      if (
        requireActivation &&
        typeof navigator !== 'undefined' &&
        'userActivation' in navigator &&
        navigator.userActivation &&
        !navigator.userActivation.hasBeenActive
      ) {
        return null;
      }
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      if (
        requireActivation &&
        typeof navigator !== 'undefined' &&
        'userActivation' in navigator &&
        navigator.userActivation &&
        !navigator.userActivation.hasBeenActive
      ) {
        return null;
      }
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
    const ctx = this.ensureContext(!bypassThrottle);
    if (!ctx) return false;
    this.lastChatMsgAt = now;

    try {
      const vol = this.normalizeVolume(volume) * 0.22;
      const t = ctx.currentTime;
      const notes = [
        { freq: 659.25, start: 0, dur: 0.095 },
        { freq: 880.0, start: 0.095, dur: 0.165 },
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
    const ctx = this.ensureContext(!bypassThrottle);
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

  public playUiSelect(volume = 0.7, bypassThrottle = false): boolean {
    const now = Date.now();
    if (!bypassThrottle && now - this.lastUiSelectAt < UI_SELECT_THROTTLE_MS) return false;
    const ctx = this.ensureContext(!bypassThrottle);
    if (!ctx) return false;
    this.lastUiSelectAt = now;

    try {
      const vol = this.normalizeVolume(volume) * 0.08;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(640, t + 0.032);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.042);
      return true;
    } catch {
      return false;
    }
  }

  public playUiHover(volume = 0.7, bypassThrottle = false): boolean {
    const now = Date.now();
    if (!bypassThrottle && now - this.lastUiHoverAt < UI_HOVER_THROTTLE_MS) return false;
    const ctx = this.ensureContext(!bypassThrottle);
    if (!ctx) return false;
    this.lastUiHoverAt = now;

    try {
      const vol = this.normalizeVolume(volume) * 0.032;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(455, t + 0.02);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.028);
      return true;
    } catch {
      return false;
    }
  }

  public playKeyTick(volume = 0.7, bypassThrottle = false): boolean {
    const now = Date.now();
    if (!bypassThrottle && now - this.lastKeyTickAt < KEY_TICK_THROTTLE_MS) return false;
    const ctx = this.ensureContext(!bypassThrottle);
    if (!ctx) return false;
    this.lastKeyTickAt = now;

    try {
      const vol = this.normalizeVolume(volume) * 0.042;
      const t = ctx.currentTime;
      const jitter = 0.92 + Math.random() * 0.16;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(980 * jitter, t);
      filter.Q.setValueAtTime(1.4, t);

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(260 * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(140 * jitter, t + 0.016);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.024);
      return true;
    } catch {
      return false;
    }
  }

  public playUserOnline(volume = 0.7, bypassThrottle = false): boolean {
    const now = Date.now();
    if (!bypassThrottle && now - this.lastUserOnlineAt < USER_ONLINE_THROTTLE_MS) return false;
    const ctx = this.ensureContext(!bypassThrottle);
    if (!ctx) return false;
    this.lastUserOnlineAt = now;

    try {
      const vol = this.normalizeVolume(volume) * 0.16;
      const t = ctx.currentTime;
      const notes = [
        { freq: 523.25, start: 0, dur: 0.09 },
        { freq: 659.25, start: 0.085, dur: 0.1 },
        { freq: 783.99, start: 0.175, dur: 0.165 },
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, t + n.start);
        overtone.type = 'sine';
        overtone.frequency.setValueAtTime(n.freq * 2, t + n.start);

        gain.gain.setValueAtTime(0.0001, t + n.start);
        gain.gain.exponentialRampToValueAtTime(vol, t + n.start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + n.start + n.dur);

        osc.connect(gain);
        overtone.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t + n.start);
        overtone.start(t + n.start);
        osc.stop(t + n.start + n.dur + 0.01);
        overtone.stop(t + n.start + n.dur + 0.01);
      }
      return true;
    } catch {
      return false;
    }
  }

  public resetForTests(): void {
    this.lastChatMsgAt = 0;
    this.lastNudgeAt = 0;
    this.lastUiSelectAt = 0;
    this.lastUiHoverAt = 0;
    this.lastKeyTickAt = 0;
    this.lastUserOnlineAt = 0;
    this.unlockAttached = false;
    if (this.ctx && typeof this.ctx.close === 'function' && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }
}

export const SoundEngine = new SoundEngineImpl();
