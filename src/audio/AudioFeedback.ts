/**
 * Procedural sound effects via the Web Audio API (no audio files).
 *
 * iOS Safari rules this class is built around (see docs/TECH.md, "Audio"):
 * - An AudioContext only starts inside a *user-activation* event. On iOS that
 *   is `touchend` / `pointerup` / `click` — NOT `touchstart` / `pointerdown`,
 *   which is where Phaser delivers taps. So the scene calls `unlock()` from
 *   both; the call made on touchend is the one that actually starts output.
 * - A context can be `suspended` (not yet allowed, or paused) or, in WebKit,
 *   `interrupted` (phone call, Siri, backgrounding). We resume it on every
 *   gesture until it reports `running`, and rebuild it if it is `closed` or
 *   keeps refusing to resume.
 * - A one-sample silent buffer is played inside the gesture (classic WebKit
 *   unlock), and on iOS 16.4+ `navigator.audioSession.type` is set so the
 *   sounds use the media channel instead of the ringer-muted ambient one.
 * - Every failure is swallowed and recorded in `diagnostics`: sound can never
 *   break gameplay.
 * - The context factory and the audio-session object are injectable so the
 *   lifecycle is unit-testable.
 */
import type { SoundKind, Tone } from '../feedback/config';

/** The subset of AudioContext we use (lets tests pass a fake). */
export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: string;
  readonly destination: AudioNode;
  readonly sampleRate?: number;
  onstatechange?: ((this: unknown, ev: Event) => unknown) | null;
  resume(): Promise<void>;
  close?(): Promise<void>;
  createOscillator(): OscillatorNode;
  createGain(): GainNode;
  createBuffer?(channels: number, length: number, sampleRate: number): AudioBuffer;
  createBufferSource?(): AudioBufferSourceNode;
}

export type AudioContextFactory = () => AudioContextLike | null;

/** WebKit's Audio Session API (Safari 16.4+). */
export interface AudioSessionLike {
  type: string;
}

export function defaultAudioContextFactory(): AudioContextLike | null {
  const w = globalThis as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  return Ctor ? new Ctor() : null;
}

export function defaultAudioSession(): AudioSessionLike | null {
  const nav = (globalThis as unknown as { navigator?: { audioSession?: AudioSessionLike } }).navigator;
  return nav?.audioSession ?? null;
}

export interface AudioFeedbackOptions {
  readonly masterGain: number;
  readonly sounds: Readonly<Record<SoundKind, readonly Tone[]>>;
  /** navigator.audioSession.type while sound is on (null = leave untouched). */
  readonly sessionType?: string | null;
  /** Gestures that fail to resume a context before it is rebuilt. */
  readonly rebuildAfterFailedResumes?: number;
  readonly factory?: AudioContextFactory;
  readonly session?: () => AudioSessionLike | null;
  readonly enabled?: boolean;
  /** Clock for log timestamps (ms). */
  readonly now?: () => number;
}

/** Snapshot for the ?debug panel and smoke tests. */
export interface AudioDiagnostics {
  readonly state: string;
  readonly enabled: boolean;
  readonly contextsCreated: number;
  readonly unlockAttempts: number;
  readonly resumeOk: number;
  readonly resumeFailed: number;
  readonly lastUnlock: string;
  readonly playAttempts: number;
  readonly played: number;
  readonly lastSkip: string;
  readonly lastError: string;
  readonly session: string;
  readonly log: readonly string[];
}

const LOG_SIZE = 6;

export class AudioFeedback {
  private ctx: AudioContextLike | null = null;
  private master: GainNode | null = null;
  private failed = false;
  private enabled: boolean;
  private readonly factory: AudioContextFactory;
  private readonly sessionFn: () => AudioSessionLike | null;
  private readonly now: () => number;

  /** Number of sounds actually scheduled (for diagnostics/tests). */
  played = 0;
  private contextsCreated = 0;
  private unlockAttempts = 0;
  private resumeOk = 0;
  private resumeFailed = 0;
  /** Consecutive gesture resumes that did not reach 'running'. */
  private failedStreak = 0;
  private resumePending = false;
  private playAttempts = 0;
  private lastUnlock = '-';
  private lastSkip = '-';
  private lastError = '-';
  private readonly log: string[] = [];

  constructor(private readonly opts: AudioFeedbackOptions) {
    this.enabled = opts.enabled ?? true;
    this.factory = opts.factory ?? defaultAudioContextFactory;
    this.sessionFn = opts.session ?? defaultAudioSession;
    this.now = opts.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /** 'none' until unlocked; then the AudioContext state; 'unavailable' if Web Audio is missing. */
  get state(): string {
    if (this.failed) return 'unavailable';
    return this.ctx?.state ?? 'none';
  }

  get isRunning(): boolean {
    return this.state === 'running';
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.note(`sound ${on ? 'on' : 'off'}`);
    if (this.ctx) this.applySession();
  }

  /**
   * Call from user-gesture handlers (pointerdown AND touchend / pointerup /
   * click). Creates the context on first call, plays a silent unlock buffer
   * and resumes it unless it is already running. Safe to call repeatedly;
   * a running context makes this a no-op.
   */
  unlock(source = 'gesture'): void {
    if (this.failed) return;
    if (this.ctx && this.ctx.state === 'running') return;
    this.unlockAttempts += 1;
    try {
      if (this.ctx && (this.ctx.state === 'closed' || this.failedStreak >= this.rebuildLimit)) {
        this.note(`rebuild (${this.ctx.state}, streak ${this.failedStreak})`);
        this.dropContext();
      }
      if (!this.ctx) {
        const ctx = this.factory();
        if (!ctx) {
          this.failed = true;
          this.lastError = 'Web Audio not supported';
          this.note('no Web Audio');
          return;
        }
        this.ctx = ctx;
        this.contextsCreated += 1;
        this.master = ctx.createGain();
        this.master.gain.value = this.opts.masterGain;
        this.master.connect(ctx.destination);
        ctx.onstatechange = () => this.note(`state → ${ctx.state}`);
        this.note(`created (${ctx.state})`);
      }
      this.applySession();
      const ctx = this.ctx;
      const before = ctx.state;
      // A refusal on pointerdown (= touchstart, not user activation on iOS)
      // is expected and must not trigger a rebuild.
      const countsForRebuild = source !== 'pointerdown';
      this.playSilentBuffer();
      if (ctx.state !== 'running') {
        this.resumePending = true;
        ctx
          .resume()
          .then(() => {
            this.resumePending = false;
            if (ctx !== this.ctx) return;
            if (ctx.state === 'running') {
              this.resumeOk += 1;
              this.failedStreak = 0;
            } else {
              this.resumeFailed += 1;
              if (countsForRebuild) this.failedStreak += 1;
            }
            this.lastUnlock = `${source}: ${before} → ${ctx.state}`;
            this.note(this.lastUnlock);
          })
          .catch((e: unknown) => {
            this.resumePending = false;
            if (ctx !== this.ctx) return;
            this.resumeFailed += 1;
            if (countsForRebuild) this.failedStreak += 1;
            this.recordError(`resume (${source})`, e);
          });
      } else {
        this.lastUnlock = `${source}: running`;
      }
    } catch (e) {
      this.recordError(`unlock (${source})`, e);
      this.dropContext();
    }
  }

  /**
   * Page became visible again: try to resume a suspended/interrupted context.
   * Without a gesture iOS may refuse; the next tap's unlock() then fixes it.
   */
  onVisible(): void {
    if (!this.ctx || this.failed || this.ctx.state === 'running') return;
    this.note(`visible (${this.ctx.state})`);
    const ctx = this.ctx;
    ctx.resume().catch((e: unknown) => this.recordError('resume (visible)', e));
  }

  play(kind: SoundKind): void {
    this.playAttempts += 1;
    if (!this.enabled) return this.skip(kind, 'sound off');
    if (this.failed) return this.skip(kind, 'unavailable');
    if (!this.ctx) return this.skip(kind, 'no context');
    if (this.ctx.state !== 'running') {
      // Not allowed to start here; the gesture listeners will resume it.
      return this.skip(kind, `ctx ${this.ctx.state}`);
    }
    try {
      this.schedule(this.opts.sounds[kind]);
      this.played += 1;
    } catch (e) {
      this.recordError(`play ${kind}`, e);
    }
  }

  get diagnostics(): AudioDiagnostics {
    let session = 'n/a';
    try {
      session = this.sessionFn()?.type ?? 'n/a';
    } catch {
      session = 'error';
    }
    return {
      state: this.state + (this.resumePending ? ' (resuming)' : ''),
      enabled: this.enabled,
      contextsCreated: this.contextsCreated,
      unlockAttempts: this.unlockAttempts,
      resumeOk: this.resumeOk,
      resumeFailed: this.resumeFailed,
      lastUnlock: this.lastUnlock,
      playAttempts: this.playAttempts,
      played: this.played,
      lastSkip: this.lastSkip,
      lastError: this.lastError,
      session,
      log: [...this.log],
    };
  }

  // ───────────────────────────── internals ─────────────────────────────

  private get rebuildLimit(): number {
    return this.opts.rebuildAfterFailedResumes ?? 3;
  }

  private applySession(): void {
    const type = this.opts.sessionType;
    if (!type) return;
    try {
      const s = this.sessionFn();
      // While sound is off use 'ambient' so we never interrupt the user's music.
      const want = this.enabled ? type : 'ambient';
      if (s && s.type !== want) s.type = want;
    } catch (e) {
      this.recordError('audioSession', e);
    }
  }

  /** WebKit unlock: start a 1-sample silent buffer inside the gesture. */
  private playSilentBuffer(): void {
    const ctx = this.ctx;
    if (!ctx || !ctx.createBuffer || !ctx.createBufferSource || !this.master) return;
    const buf = ctx.createBuffer(1, 1, ctx.sampleRate ?? 44100);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
    src.onended = () => src.disconnect();
  }

  private dropContext(): void {
    const old = this.ctx;
    this.ctx = null;
    this.master = null;
    this.failedStreak = 0;
    this.resumePending = false;
    if (old) {
      old.onstatechange = null;
      old.close?.().catch(() => undefined);
    }
  }

  private skip(kind: SoundKind, why: string): void {
    this.lastSkip = `${kind}: ${why}`;
  }

  private recordError(where: string, e: unknown): void {
    const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    this.lastError = `${where}: ${msg}`;
    this.note(this.lastError);
  }

  private note(msg: string): void {
    this.log.push(`${(this.now() / 1000).toFixed(1)}s ${msg}`);
    if (this.log.length > LOG_SIZE) this.log.shift();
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
