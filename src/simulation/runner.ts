/**
 * Virtual-clock session runner. Drives a fresh GameSession with a synthetic
 * player. Every shot is resolved by GameSession.shoot(t); the runner never
 * evaluates or forces outcomes and never retries based on a result.
 */
import type { GameConfig } from '../core/config';
import { normalizeDeg } from '../core/ring';
import { GameSession, type Rng, type ShotAttempt } from '../core/session';
import type { MissReason, Outcome } from '../core/shot';
import type { PlayerModel } from './players';
import { normal } from './rng';

export const DEFAULT_TIME_STEP_MS = 16;
export const DEFAULT_LIMITS = Object.freeze({ maxDurationMs: 300_000, maxAttempts: 1000 });

export type Termination = 'gameover' | 'time-limit' | 'attempt-limit';
/** Diagnostic scripts may also simply run out of taps. Never mixed into experiment statistics. */
export type ScriptedTermination = Termination | 'script-end';

export interface RunOptions {
  readonly timeStepMs?: number;
  readonly maxDurationMs?: number;
  readonly maxAttempts?: number;
  readonly trace?: boolean;
}

export interface ShotRecord {
  readonly timeMs: number;
  readonly observedAtMs: number;
  readonly targetIndex: number;
  readonly intendedIndex: number;
  readonly timingErrorMs: number;
  readonly revolutionsSkipped: number;
  readonly speedBefore: number;
  readonly outcome: Outcome;
  readonly missReason: MissReason | null;
  readonly offsetDeg: number;
  readonly points: number;
  readonly score: number;
  readonly combo: number;
  readonly lives: number;
  readonly speedAfter: number;
}

export interface SessionResult {
  readonly termination: Termination;
  readonly durationMs: number;
  readonly score: number;
  readonly bestCombo: number;
  readonly livesLeft: number;
  readonly attempted: number;
  readonly accepted: number;
  readonly rejected: number;
  readonly locked: number;
  readonly hit: number;
  readonly perfect: number;
  readonly miss: number;
  readonly wrongColour: number;
  readonly gap: number;
  readonly firstMissMs: number | null;
  readonly maxSpeed: number;
  readonly capReachedMs: number | null;
  /** Intervals between consecutive accepted shots, ms. */
  readonly interShotMs: readonly number[];
  /** Pre-shot speed and outcome of every accepted shot (for speed bands). */
  readonly shotSpeeds: readonly number[];
  readonly shotOutcomes: readonly Outcome[];
  /** Every timestamp passed to advanceTo/shoot, in order (only with trace). */
  readonly clock?: readonly number[];
  readonly shots?: readonly ShotRecord[];
}

/** Mutable accumulator shared by the model-driven and scripted runners. */
class Recorder {
  attempted = 0;
  accepted = 0;
  rejected = 0;
  locked = 0;
  hit = 0;
  perfect = 0;
  miss = 0;
  wrongColour = 0;
  gap = 0;
  firstMissMs: number | null = null;
  maxSpeed: number;
  capReachedMs: number | null = null;
  lastAcceptedMs: number | null = null;
  readonly interShotMs: number[] = [];
  readonly shotSpeeds: number[] = [];
  readonly shotOutcomes: Outcome[] = [];
  readonly clock: number[] | undefined;
  readonly shots: ShotRecord[] | undefined;

  constructor(
    readonly session: GameSession,
    readonly stepMs: number,
    trace: boolean,
  ) {
    this.maxSpeed = session.config.startSpeedDegPerSec;
    if (session.config.startSpeedDegPerSec >= session.config.maxSpeedDegPerSec) this.capReachedMs = 0;
    this.clock = trace ? [] : undefined;
    this.shots = trace ? [] : undefined;
  }

  /** 16 ms steps (never above maxStepMs), then an exact final substep to `toMs`. */
  advance(fromMs: number, toMs: number): void {
    const s = this.session;
    for (let k = 1; fromMs + k * this.stepMs < toMs; k++) {
      const t = fromMs + k * this.stepMs;
      s.advanceTo(t);
      this.clock?.push(t);
    }
    s.advanceTo(toMs);
    this.clock?.push(toMs);
  }

  shoot(timeMs: number, meta: Omit<ShotRecord, 'timeMs' | 'speedBefore' | 'outcome' | 'missReason' | 'offsetDeg' | 'points' | 'score' | 'combo' | 'lives' | 'speedAfter'> | null): ShotAttempt {
    const speedBefore = this.session.snapshot().speedDegPerSec;
    const r = this.session.shoot(timeMs);
    this.attempted += 1;
    if (!r.accepted) {
      this.rejected += 1;
      if (r.reason === 'locked') this.locked += 1;
      return r;
    }
    this.accepted += 1;
    if (r.outcome === 'hit') this.hit += 1;
    else if (r.outcome === 'perfect') this.perfect += 1;
    else {
      this.miss += 1;
      if (r.missReason === 'gap') this.gap += 1;
      else this.wrongColour += 1;
      if (this.firstMissMs === null) this.firstMissMs = timeMs;
    }
    if (this.lastAcceptedMs !== null) this.interShotMs.push(timeMs - this.lastAcceptedMs);
    this.lastAcceptedMs = timeMs;
    this.shotSpeeds.push(speedBefore);
    this.shotOutcomes.push(r.outcome);
    this.maxSpeed = Math.max(this.maxSpeed, r.speedDegPerSec);
    if (this.capReachedMs === null && r.speedDegPerSec >= this.session.config.maxSpeedDegPerSec) this.capReachedMs = timeMs;
    this.shots?.push({
      timeMs,
      observedAtMs: meta?.observedAtMs ?? timeMs,
      targetIndex: r.targetIndex,
      intendedIndex: meta?.intendedIndex ?? -1,
      timingErrorMs: meta?.timingErrorMs ?? 0,
      revolutionsSkipped: meta?.revolutionsSkipped ?? 0,
      speedBefore,
      outcome: r.outcome,
      missReason: r.missReason,
      offsetDeg: r.offsetDeg,
      points: r.points,
      score: r.score,
      combo: r.combo,
      lives: r.lives,
      speedAfter: r.speedDegPerSec,
    });
    return r;
  }

  finish<T extends ScriptedTermination>(termination: T, durationMs: number): Omit<SessionResult, 'termination'> & { readonly termination: T } {
    const snap = this.session.snapshot();
    return {
      termination,
      durationMs,
      score: snap.score,
      bestCombo: snap.bestCombo,
      livesLeft: snap.lives,
      attempted: this.attempted,
      accepted: this.accepted,
      rejected: this.rejected,
      locked: this.locked,
      hit: this.hit,
      perfect: this.perfect,
      miss: this.miss,
      wrongColour: this.wrongColour,
      gap: this.gap,
      firstMissMs: this.firstMissMs,
      maxSpeed: this.maxSpeed,
      capReachedMs: this.capReachedMs,
      interShotMs: this.interShotMs,
      shotSpeeds: this.shotSpeeds,
      shotOutcomes: this.shotOutcomes,
      ...(this.clock ? { clock: this.clock } : {}),
      ...(this.shots ? { shots: this.shots } : {}),
    };
  }
}

function stepFor(config: GameConfig, opts: RunOptions): number {
  const step = Math.min(opts.timeStepMs ?? DEFAULT_TIME_STEP_MS, config.maxStepMs);
  if (!(step > 0) || !Number.isFinite(step)) throw new Error('timeStepMs must be a positive finite number');
  return step;
}

/** Centre of sector i in ring-local degrees (same geometry as core/shot.ts nearestSector). */
function sectorCentreDeg(i: number, config: GameConfig): number {
  const slot = config.ring.sectorArc + config.ring.gapArc;
  return i * slot + slot / 2;
}

/**
 * One synthetic session. `gameRng` feeds GameSession target picks; `playerRng`
 * feeds colour errors and timing errors. Both are consumed in a fixed order.
 */
export function runSession(
  config: GameConfig,
  model: PlayerModel,
  gameRng: Rng,
  playerRng: Rng,
  opts: RunOptions = {},
): SessionResult {
  const maxDurationMs = opts.maxDurationMs ?? DEFAULT_LIMITS.maxDurationMs;
  const maxAttempts = opts.maxAttempts ?? DEFAULT_LIMITS.maxAttempts;
  const session = new GameSession(config, gameRng);
  const rec = new Recorder(session, stepFor(config, opts), opts.trace === true);
  const n = config.ring.sectorCount;

  let now = 0;
  session.start(now);
  rec.clock?.push(now);
  let lockUntil = now + config.inputLockMs;

  for (;;) {
    if (session.currentPhase === 'gameover') return rec.finish('gameover', now);
    if (rec.attempted >= maxAttempts) return rec.finish('attempt-limit', now);

    // 1. Observe.
    const snap = session.snapshot();
    const observedAt = now;
    const speed = snap.speedDegPerSec;
    // 2. Choose the sector to aim at (colour error → uniformly another colour).
    let intended = snap.targetIndex;
    if (model.colourErrorRate > 0 && playerRng() < model.colourErrorRate) {
      intended = (snap.targetIndex + 1 + Math.floor(playerRng() * (n - 1))) % n;
    }
    // 3. Predict the next centre alignment: ring rotation r must satisfy −r ≡ centre.
    const periodMs = (360 / speed) * 1000;
    const deltaMs = (normalizeDeg(-sectorCentreDeg(intended, config) - snap.ringAngleDeg) / speed) * 1000;
    // 4. Timing error, sampled once per action.
    const err = model.timingSigmaMs > 0 ? normal(playerRng) * model.timingSigmaMs : 0;
    // 5. Later revolution if too early for preparation or the input lock; error kept.
    const earliest = Math.max(observedAt + model.preparationMs, lockUntil);
    let k = 0;
    let scheduled = observedAt + deltaMs + err;
    while (scheduled < earliest) scheduled = observedAt + deltaMs + ++k * periodMs + err;

    if (scheduled > maxDurationMs) {
      rec.advance(now, maxDurationMs);
      return rec.finish('time-limit', maxDurationMs);
    }
    // 6. Advance virtual time and shoot.
    rec.advance(now, scheduled);
    now = scheduled;
    const r = rec.shoot(now, { observedAtMs: observedAt, targetIndex: snap.targetIndex, intendedIndex: intended, timingErrorMs: err, revolutionsSkipped: k });
    if (r.accepted) lockUntil = now + config.inputLockMs;
  }
}

/** Result of a diagnostic script. Not a SessionResult: `aggregate()` does not accept it. */
export type ScriptedResult = Omit<SessionResult, 'termination'> & { readonly termination: ScriptedTermination };

/**
 * Diagnostic scripted taps at fixed virtual times (rapid taps, locked inputs).
 * Inputs are submitted exactly as given, including ones the lock rejects and
 * ones after Game Over (rejected as not-playing). Honours the same limits as
 * runSession: no tap after maxDurationMs (→ 'time-limit', duration = limit),
 * at most maxAttempts submitted (→ 'attempt-limit'). Otherwise ends with
 * 'gameover' or, when the taps run out, 'script-end'.
 */
export function runScripted(
  config: GameConfig,
  tapTimesMs: readonly number[],
  gameRng: Rng,
  opts: RunOptions = {},
): ScriptedResult {
  const maxDurationMs = opts.maxDurationMs ?? DEFAULT_LIMITS.maxDurationMs;
  const maxAttempts = opts.maxAttempts ?? DEFAULT_LIMITS.maxAttempts;
  const session = new GameSession(config, gameRng);
  const rec = new Recorder(session, stepFor(config, opts), opts.trace === true);
  let now = 0;
  session.start(now);
  for (const t of tapTimesMs) {
    if (!Number.isFinite(t) || t < now) throw new Error('tap times must be finite and non-decreasing');
    if (t > maxDurationMs) {
      if (session.currentPhase === 'gameover') break;
      rec.advance(now, maxDurationMs);
      return rec.finish('time-limit', maxDurationMs);
    }
    if (rec.attempted >= maxAttempts) return rec.finish('attempt-limit', now);
    if (session.currentPhase === 'gameover') {
      rec.shoot(t, null); // must be rejected: no gameplay input after Game Over
      continue;
    }
    rec.advance(now, t);
    now = t;
    rec.shoot(t, null);
  }
  return rec.finish(session.currentPhase === 'gameover' ? 'gameover' : 'script-end', now);
}
