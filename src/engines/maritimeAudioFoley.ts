import type { SeaStateMode } from './maritimePort3dEngine';

/**
 * Pure Web Audio API Procedural Maritime Harbor Foley Engine.
 *
 * - Strictly MUTED by default (`enabled = false`): never creates an AudioContext
 *   until the user explicitly opts in via the stage Sound toggle.
 * - Zero external audio assets (100% CSP `default-src 'self'` compliant).
 * - Synthesizes 3 harmonic harbor foley layers:
 *   1. Gentle continuous harbor wave wash (pink/brown noise + lowpass + ocean swell LFO)
 *   2. Deep ship horn resonance on vessel berthing (detuned maritime brass harmonics + echo)
 *   3. Subtle hydraulic gantry chime on STS container lift (pneumatic ramp + dual-tone safety bell)
 * - Auto-silences smoothly on `document.hidden`, `tvt:pause-bg-webgl` (e.g., Docs drawer open),
 *   stage pause, or unmount `dispose()`.
 */

export const SHIP_HORN_FREQUENCIES_HZ = [58.27, 116.54, 174.61] as const; // Bb1, Bb2, F3
export const GANTRY_CHIME_FREQUENCIES_HZ = [523.25, 659.25] as const; // C5 -> E5 industrial safety chime

export interface AudioContextConstructorLike {
  new (): AudioContext;
}

export interface MaritimeFoleySnapshot {
  readonly supported: boolean;
  readonly enabled: boolean;
  readonly silenced: boolean;
  readonly seaState: SeaStateMode;
  readonly hornCount: number;
  readonly chimeCount: number;
}

export interface MaritimeHarborFoleyOptions {
  readonly audioContextCtor?: AudioContextConstructorLike | null;
  readonly autoAttachLifecycle?: boolean;
}

export function resolveAudioContextCtor(
  explicitCtor?: AudioContextConstructorLike | null,
): AudioContextConstructorLike | null {
  if (explicitCtor !== undefined) {
    return explicitCtor;
  }
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    AudioContext?: AudioContextConstructorLike;
    webkitAudioContext?: AudioContextConstructorLike;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export function isWebAudioSupported(
  explicitCtor?: AudioContextConstructorLike | null,
): boolean {
  return resolveAudioContextCtor(explicitCtor) !== null;
}

/**
 * Computes calm vs Beaufort-8 storm wave wash target gain.
 * Kept gentle so background ambiance never fatigues the user.
 */
export function computeHarborWaveGain(seaState: SeaStateMode): number {
  return seaState === 'storm' ? 0.19 : 0.11;
}

function createBrownPinkNoiseBuffer(ctx: AudioContext, durationSec = 3.0): AudioBuffer {
  const sampleRate = Math.max(8000, ctx.sampleRate || 44100);
  const length = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  // Deterministic LCG + single-pole leaky integrator produces smooth oceanic surf spectrum
  let seed = 0x1a2b3c4d;
  let last = 0;
  for (let i = 0; i < length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const white = (seed / 0xffffffff) * 2 - 1;
    last = (last + 0.035 * white) / 1.035;
    // Apply soft loop crossfade at edges so looping has zero audible click
    const edgeFade =
      i < 512
        ? i / 512
        : i > length - 512
          ? (length - i) / 512
          : 1;
    data[i] = Math.max(-1, Math.min(1, last * 3.1)) * edgeFade;
  }
  return buffer;
}

export class MaritimeHarborFoley {
  private readonly ctor: AudioContextConstructorLike | null;
  private readonly autoAttachLifecycle: boolean;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private waveGain: GainNode | null = null;
  private waveFilter: BiquadFilterNode | null = null;
  private waveSource: AudioBufferSourceNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
  private lfoGain: GainNode | null = null;

  private enabled = false;
  private isDocumentHidden = false;
  private isModalPaused = false;
  private isStagePaused = false;
  private isDisposed = false;
  private seaState: SeaStateMode = 'calm';
  private hornCount = 0;
  private chimeCount = 0;
  private lastHornAtMs = -10_000;
  private lastChimeAtMs = -10_000;

  public constructor(options: MaritimeHarborFoleyOptions = {}) {
    this.ctor = resolveAudioContextCtor(options.audioContextCtor);
    this.autoAttachLifecycle = options.autoAttachLifecycle ?? true;

    if (this.autoAttachLifecycle && typeof document !== 'undefined') {
      this.isDocumentHidden = Boolean(document.hidden);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (this.autoAttachLifecycle && typeof window !== 'undefined') {
      window.addEventListener('tvt:pause-bg-webgl', this.handleModalPause);
    }
  }

  public get supported(): boolean {
    return this.ctor !== null;
  }

  public get isEnabled(): boolean {
    return this.enabled;
  }

  public get isSilenced(): boolean {
    return (
      !this.enabled ||
      this.isDisposed ||
      this.isDocumentHidden ||
      this.isModalPaused ||
      this.isStagePaused
    );
  }

  public getSnapshot(): MaritimeFoleySnapshot {
    return {
      supported: this.supported,
      enabled: this.enabled,
      silenced: this.isSilenced,
      seaState: this.seaState,
      hornCount: this.hornCount,
      chimeCount: this.chimeCount,
    };
  }

  public setEnabled(next: boolean): boolean {
    if (this.isDisposed) return false;
    if (!next) {
      this.enabled = false;
      this.syncOutputGain();
      return false;
    }

    if (!this.ctor) {
      this.enabled = false;
      return false;
    }

    if (!this.ensureGraph()) {
      this.enabled = false;
      return false;
    }

    this.enabled = true;
    this.syncOutputGain();
    return true;
  }

  public toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  public setSeaState(mode: SeaStateMode): void {
    this.seaState = mode;
    if (!this.ctx || !this.waveGain || !this.waveFilter) return;
    const now = this.ctx.currentTime;
    const targetGain = computeHarborWaveGain(mode);
    const targetCutoff = mode === 'storm' ? 480 : 300;
    try {
      this.waveGain.gain.cancelScheduledValues(now);
      this.waveGain.gain.setTargetAtTime(targetGain, now, 0.35);
      this.waveFilter.frequency.cancelScheduledValues(now);
      this.waveFilter.frequency.setTargetAtTime(targetCutoff, now, 0.35);
    } catch {
      // Defensive guard for minimal mock AudioContext params
    }
  }

  public setStagePaused(paused: boolean): void {
    this.isStagePaused = paused;
    this.syncOutputGain();
  }

  public setModalPaused(paused: boolean): void {
    this.isModalPaused = paused;
    this.syncOutputGain();
  }

  public setDocumentHidden(hidden: boolean): void {
    this.isDocumentHidden = hidden;
    this.syncOutputGain();
  }

  /**
   * Deep maritime vessel horn resonance when MV Meridian Vanguard berths at CM-04.
   * Throttled so rapid phase toggling never stacks harsh voices.
   */
  public triggerShipHorn(nowMs = Date.now()): boolean {
    if (this.isSilenced || !this.ctx || !this.masterGain) return false;
    if (nowMs - this.lastHornAtMs < 2200) return false;
    this.lastHornAtMs = nowMs;

    try {
      const t0 = this.ctx.currentTime + 0.02;
      const hornBus = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, t0);
      filter.Q.setValueAtTime(2.2, t0);

      hornBus.gain.setValueAtTime(0.0001, t0);
      hornBus.gain.linearRampToValueAtTime(0.14, t0 + 0.28);
      hornBus.gain.exponentialRampToValueAtTime(0.095, t0 + 1.45);
      hornBus.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.45);

      filter.connect(hornBus);
      hornBus.connect(this.masterGain);

      const types: readonly OscillatorType[] = ['sine', 'sawtooth', 'triangle'];
      const detunes: readonly number[] = [0, -6, 5];
      for (let i = 0; i < SHIP_HORN_FREQUENCIES_HZ.length; i++) {
        const osc = this.ctx.createOscillator();
        osc.type = types[i];
        osc.frequency.setValueAtTime(SHIP_HORN_FREQUENCIES_HZ[i], t0);
        if (osc.detune) {
          osc.detune.setValueAtTime(detunes[i], t0);
        }
        osc.connect(filter);
        osc.start(t0);
        osc.stop(t0 + 2.55);
      }

      this.hornCount += 1;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Subtle hydraulic winch ramp + crisp two-tone STS gantry safety chime on container lift.
   */
  public triggerGantryHoistChime(nowMs = Date.now()): boolean {
    if (this.isSilenced || !this.ctx || !this.masterGain) return false;
    if (nowMs - this.lastChimeAtMs < 1100) return false;
    this.lastChimeAtMs = nowMs;

    try {
      const t0 = this.ctx.currentTime + 0.01;

      // 1. Two-tone harmonic industrial chime (C5 -> E5)
      for (let i = 0; i < GANTRY_CHIME_FREQUENCIES_HZ.length; i++) {
        const start = t0 + i * 0.14;
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(GANTRY_CHIME_FREQUENCIES_HZ[i], start);

        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(0.065, start + 0.02);
        env.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);

        osc.connect(env);
        env.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.46);
      }

      // 2. Soft low hydraulic motor hum sweep (140Hz -> 210Hz)
      const winchOsc = this.ctx.createOscillator();
      const winchFilter = this.ctx.createBiquadFilter();
      const winchGain = this.ctx.createGain();
      winchOsc.type = 'sine';
      winchOsc.frequency.setValueAtTime(140, t0);
      winchOsc.frequency.linearRampToValueAtTime(210, t0 + 0.55);
      winchFilter.type = 'bandpass';
      winchFilter.frequency.setValueAtTime(260, t0);
      winchGain.gain.setValueAtTime(0.0001, t0);
      winchGain.gain.linearRampToValueAtTime(0.045, t0 + 0.12);
      winchGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.65);

      winchOsc.connect(winchFilter);
      winchFilter.connect(winchGain);
      winchGain.connect(this.masterGain);
      winchOsc.start(t0);
      winchOsc.stop(t0 + 0.7);

      this.chimeCount += 1;
      return true;
    } catch {
      return false;
    }
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.enabled = false;

    if (this.autoAttachLifecycle && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (this.autoAttachLifecycle && typeof window !== 'undefined') {
      window.removeEventListener('tvt:pause-bg-webgl', this.handleModalPause);
    }

    try {
      this.waveSource?.stop();
    } catch {
      // ignore if already stopped
    }
    try {
      this.lfoOsc?.stop();
    } catch {
      // ignore if already stopped
    }
    try {
      this.waveSource?.disconnect();
      this.waveFilter?.disconnect();
      this.waveGain?.disconnect();
      this.lfoOsc?.disconnect();
      this.lfoGain?.disconnect();
      this.masterGain?.disconnect();
    } catch {
      // ignore disconnect errors during teardown
    }

    if (this.ctx && typeof this.ctx.close === 'function') {
      void this.ctx.close().catch(() => {});
    }

    this.waveSource = null;
    this.waveFilter = null;
    this.waveGain = null;
    this.lfoOsc = null;
    this.lfoGain = null;
    this.masterGain = null;
    this.ctx = null;
  }

  private ensureGraph(): boolean {
    if (this.ctx && this.masterGain) {
      return true;
    }
    if (!this.ctor) {
      return false;
    }

    try {
      const ctx = new this.ctor();
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      masterGain.connect(ctx.destination);

      // Continuous harbor wave wash layer
      const noiseBuf = createBrownPinkNoiseBuffer(ctx, 3.0);
      const waveSource = ctx.createBufferSource();
      waveSource.buffer = noiseBuf;
      waveSource.loop = true;

      const waveFilter = ctx.createBiquadFilter();
      waveFilter.type = 'lowpass';
      waveFilter.frequency.setValueAtTime(this.seaState === 'storm' ? 480 : 300, ctx.currentTime);
      waveFilter.Q.setValueAtTime(0.85, ctx.currentTime);

      const waveGain = ctx.createGain();
      waveGain.gain.setValueAtTime(computeHarborWaveGain(this.seaState), ctx.currentTime);

      // Slow harbor swell LFO (~0.16 Hz -> 6.25s wave rhythm) modulating filter cutoff
      const lfoOsc = ctx.createOscillator();
      lfoOsc.type = 'sine';
      lfoOsc.frequency.setValueAtTime(0.16, ctx.currentTime);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(95, ctx.currentTime);

      lfoOsc.connect(lfoGain);
      lfoGain.connect(waveFilter.frequency);
      waveSource.connect(waveFilter);
      waveFilter.connect(waveGain);
      waveGain.connect(masterGain);

      waveSource.start(ctx.currentTime);
      lfoOsc.start(ctx.currentTime);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.waveSource = waveSource;
      this.waveFilter = waveFilter;
      this.waveGain = waveGain;
      this.lfoOsc = lfoOsc;
      this.lfoGain = lfoGain;
      return true;
    } catch {
      return false;
    }
  }

  private syncOutputGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const shouldSound = !this.isSilenced;
    const now = this.ctx.currentTime;
    try {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(shouldSound ? 0.55 : 0.0001, now, 0.09);
      if (shouldSound && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        void this.ctx.resume().catch(() => {});
      } else if (!shouldSound && this.ctx.state === 'running' && typeof this.ctx.suspend === 'function') {
        void this.ctx.suspend().catch(() => {});
      }
    } catch {
      // Defensive no-op on restricted browser audio contexts
    }
  }

  private readonly handleVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    this.setDocumentHidden(Boolean(document.hidden));
  };

  private readonly handleModalPause = (ev: Event): void => {
    const paused = Boolean((ev as CustomEvent<{ paused?: boolean }>).detail?.paused);
    this.setModalPaused(paused);
  };
}
