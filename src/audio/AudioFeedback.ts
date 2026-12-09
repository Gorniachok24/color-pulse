/**
 * Procedural sound effects via the Web Audio API (no audio files).
 *
 * - The AudioContext is created lazily and only inside a user gesture
 *   (`unlock()`), as iOS Safari requires. Until then `play()` is a no-op.
 * - Every failure (no Web Audio, blocked context, thrown errors) is swallowed:
 *   sound can never break gameplay.
 * - The context factory is injectable so the lifecycle is unit-testable.
 */
import type { SoundKind, Tone } from '../feedback/config';

/** The subset of AudioContext we use (lets tests pass a fake). */
export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: string;
  readonly destination: AudioNode;
  resume(): Promise<void>;
  createOscillator(): OscillatorNode;
  createGain(): GainNode;
}

export type AudioContextFactory = () => AudioContextLike | null;

export function defaultAudioContextFactory(): AudioContextLike | null {
  const w = globalThis as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  return Ctor ? new Ctor() : null;
}

export interface AudioFeedbackOptions {
  readonly masterGain: number;
  readonly sounds: Readonly<Record<SoundKind, readonly Tone[]>>;
  readonly factory?: AudioContextFactory;
  readonly enabled?: boolean;
}

export class AudioFeedback {
  private ctx: AudioContextLike | null = null;
  private master: GainNode | null = null;
  private failed = false;
  private enabled: boolean;
  private readonly factory: AudioContextFactory;
  /** Number of sounds actually scheduled (for diagnostics/tests). */
  played = 0;

  constructor(private readonly opts: AudioFeedbackOptions) {
    this.enabled = opts.enabled ?? true;
    this.factory = opts.factory ?? defaultAudioContextFactory;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /** 'none' until unlocked; then the AudioContext state; 'unavailable' on failure. */
  get state(): string {
    if (this.failed) return 'unavailable';
    return this.ctx?.state ?? 'none';
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  /**
   * Call from a user-gesture handler (pointerdown / touchend / click).
   * Creates the context on first call and resumes it if suspended or
   * interrupted (iOS). Safe to call repeatedly.
   */
  unlock(): void {
    if (this.failed) return;
    try {
      if (!this.ctx) {
        this.ctx = this.factory();
        if (!this.ctx) {
          this.failed = true;
          return;
        }
        this.master = this.ctx.createGain();
        this.master.gain.value = this.opts.masterGain;
        this.master.connect(this.ctx.destination);
        // iOS: playing a silent node inside the gesture fully unlocks output.
        this.schedule([{ at: 0, freq: 440, duration: 0.01, type: 'sine', gain: 0 }]);
      }
      if (this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => undefined);
      }
    } catch {
      this.failed = true;
      this.ctx = null;
    }
  }

  play(kind: SoundKind): void {
    if (!this.enabled || !this.ctx || this.failed) return;
    if (this.ctx.state !== 'running') return;
    try {
      this.schedule(this.opts.sounds[kind]);
      this.played += 1;
    } catch {
      // Ignore: audio must never affect gameplay.
    }
  }

  private schedule(tones: readonly Tone[]): void {
    const ctx = this.ctx;
    const out = this.master;
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    for (const t of tones) {
      const start = now + t.at;
      const end = start + t.duration;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = t.type;
      osc.frequency.setValueAtTime(t.freq, start);
      if (t.freqEnd !== undefined) osc.frequency.exponentialRampToValueAtTime(t.freqEnd, end);
      // Short attack, exponential decay — click-free envelope.
      const peak = Math.max(t.gain, 0.0001);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.008, t.duration / 4));
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(g);
      g.connect(out);
      osc.start(start);
      osc.stop(end + 0.02);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
    }
  }
}
