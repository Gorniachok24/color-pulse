/**
 * GameSession — the complete rule set of one play session.
 *
 * Pure TypeScript: no Phaser, no DOM, no wall clock. Time is passed in
 * (milliseconds on any monotonic clock, e.g. performance.now()) and
 * randomness is injected, so every rule is deterministic under test.
 */
import { DEFAULT_CONFIG, type GameConfig, validateConfig } from './config';
import { normalizeDeg } from './ring';
import { evaluateShot, type MissReason, type Outcome } from './shot';

export type Phase = 'ready' | 'playing' | 'gameover';

/** Returns a float in [0, 1). Defaults to Math.random. */
export type Rng = () => number;

export interface SessionSnapshot {
  readonly phase: Phase;
  readonly score: number;
  readonly lives: number;
  readonly combo: number;
  readonly bestCombo: number;
  readonly speedDegPerSec: number;
  /** Ring rotation, deg clockwise, normalised to [0, 360). */
  readonly ringAngleDeg: number;
  readonly targetIndex: number;
  /** Number of resolved shots this session. */
  readonly attempts: number;
}

export interface ShotResult {
  readonly accepted: true;
  readonly outcome: Outcome;
  readonly missReason: MissReason | null;
  readonly points: number;
  /** Input timestamp the shot was evaluated at. */
  readonly timeMs: number;
  /** Ring angle captured at the input moment (what was evaluated). */
  readonly ringAngleDeg: number;
  /** Target colour captured at the input moment. */
  readonly targetIndex: number;
  readonly sectorIndex: number | null;
  readonly offsetDeg: number;
  readonly score: number;
  readonly combo: number;
  readonly lives: number;
  readonly speedDegPerSec: number;
  readonly gameOver: boolean;
  /** Target for the next attempt (unchanged when the session ended). */
  readonly nextTargetIndex: number;
}

export interface RejectedShot {
  readonly accepted: false;
  readonly reason: 'not-playing' | 'locked';
}

export type ShotAttempt = ShotResult | RejectedShot;

export class GameSession {
  readonly config: GameConfig;
  private readonly rng: Rng;

  private phase: Phase = 'ready';
  private score = 0;
  private lives = 0;
  private combo = 0;
  private bestCombo = 0;
  private speed = 0;
  private angle = 0;
  private target = 0;
  private attempts = 0;
  /** Time (ms) the ring angle was last advanced to; null until first sync. */
  private clockMs: number | null = null;
  /** Inputs strictly before this time are rejected. */
  private lockUntilMs = Number.NEGATIVE_INFINITY;

  constructor(config: GameConfig = DEFAULT_CONFIG, rng: Rng = Math.random) {
    validateConfig(config);
    this.config = config;
    this.rng = rng;
    this.resetState();
  }

  snapshot(): SessionSnapshot {
    return {
      phase: this.phase,
      score: this.score,
      lives: this.lives,
      combo: this.combo,
      bestCombo: this.bestCombo,
      speedDegPerSec: this.speed,
      ringAngleDeg: this.angle,
      targetIndex: this.target,
      attempts: this.attempts,
    };
  }

  get currentPhase(): Phase {
    return this.phase;
  }

  /** READY → PLAYING. The starting input is not a shot and arms the input lock. */
  start(nowMs: number): boolean {
    if (this.phase !== 'ready') return false;
    this.beginPlaying(nowMs);
    return true;
  }

  /** Full reset to a fresh PLAYING session (used by PLAY AGAIN). Not a shot. */
  restart(nowMs: number): void {
    this.resetState();
    this.beginPlaying(nowMs);
  }

  /** Full reset back to READY. */
  reset(): void {
    this.resetState();
  }

  /**
   * Advances the ring to `nowMs`. Elapsed time is clamped to `maxStepMs`, so
   * a long pause (tab hidden, app backgrounded) never causes a large jump.
   */
  advanceTo(nowMs: number): void {
    if (this.phase !== 'playing') {
      this.clockMs = nowMs;
      return;
    }
    if (this.clockMs === null || nowMs <= this.clockMs) {
      this.clockMs = this.clockMs === null ? nowMs : Math.max(this.clockMs, nowMs);
      return;
    }
    const dt = Math.min(nowMs - this.clockMs, this.config.maxStepMs);
    this.angle = normalizeDeg(this.angle + (this.speed * dt) / 1000);
    this.clockMs = nowMs;
  }

  /** Re-anchors the clock without moving the ring (call after resume). */
  resync(nowMs: number): void {
    this.clockMs = nowMs;
  }

  /** Ring angle at an arbitrary moment near the session clock (pure read). */
  angleAt(timeMs: number): number {
    if (this.phase !== 'playing' || this.clockMs === null) return this.angle;
    let dt = timeMs - this.clockMs;
    dt = Math.max(-this.config.maxInputRewindMs, Math.min(dt, this.config.maxStepMs));
    return normalizeDeg(this.angle + (this.speed * dt) / 1000);
  }

  /**
   * Resolves one shot at the exact input moment `timeMs`.
   * The ring angle and target are captured first; nothing that happens
   * afterwards (animations, frames) can change the outcome.
   */
  shoot(timeMs: number): ShotAttempt {
    if (this.phase !== 'playing') return { accepted: false, reason: 'not-playing' };
    if (timeMs < this.lockUntilMs) return { accepted: false, reason: 'locked' };

    // 1. Capture state at the input moment.
    const ringAngleDeg = this.angleAt(timeMs);
    const targetIndex = this.target;
    // Keep ring continuity: if the input is newer than the clock, move the
    // simulation forward to it (rewinds never move the ring backwards).
    this.advanceTo(timeMs);

    // 2. Evaluate.
    const ev = evaluateShot(ringAngleDeg, targetIndex, this.config);
    const c = this.config;
    let points = 0;
    if (ev.outcome === 'miss') {
      this.lives = Math.max(0, this.lives - 1);
      this.combo = 0;
    } else {
      points = ev.outcome === 'perfect' ? c.scorePerfect : c.scoreHit;
      this.score += points;
      this.combo += 1;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.speed = Math.min(c.maxSpeedDegPerSec, this.speed + c.speedStepDegPerSec);
    }
    this.attempts += 1;
    this.lockUntilMs = timeMs + c.inputLockMs;

    // 3. Continue or end.
    const gameOver = this.lives === 0;
    if (gameOver) {
      this.phase = 'gameover';
    } else {
      this.target = this.pickTarget();
    }

    return {
      accepted: true,
      outcome: ev.outcome,
      missReason: ev.missReason,
      points,
      timeMs,
      ringAngleDeg,
      targetIndex,
      sectorIndex: ev.sectorIndex,
      offsetDeg: ev.offsetDeg,
      score: this.score,
      combo: this.combo,
      lives: this.lives,
      speedDegPerSec: this.speed,
      gameOver,
      nextTargetIndex: this.target,
    };
  }

  private beginPlaying(nowMs: number): void {
    this.phase = 'playing';
    this.clockMs = nowMs;
    this.lockUntilMs = nowMs + this.config.inputLockMs;
  }

  private resetState(): void {
    const c = this.config;
    this.phase = 'ready';
    this.score = 0;
    this.lives = c.startLives;
    this.combo = 0;
    this.bestCombo = 0;
    this.speed = c.startSpeedDegPerSec;
    this.angle = normalizeDeg(c.initialRingAngleDeg);
    this.target = c.firstTargetIndex;
    this.attempts = 0;
    this.clockMs = null;
    this.lockUntilMs = Number.NEGATIVE_INFINITY;
  }

  /** Uniform pick over all colours; repeats allowed. */
  private pickTarget(): number {
    const n = this.config.ring.sectorCount;
    const r = this.rng();
    const i = Math.floor((Number.isFinite(r) ? r : 0) * n);
    return Math.min(n - 1, Math.max(0, i));
  }
}
