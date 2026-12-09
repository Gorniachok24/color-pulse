/**
 * Balance & tuning configuration — single source of truth for gameplay numbers.
 *
 * Pure data + validation. A future task may load a remote JSON object and pass
 * it through `resolveConfig()`; no network code lives here.
 */
import type { RingConfig } from './ring';

export interface GameConfig {
  readonly ring: RingConfig;
  /** Max |offset from sector centre| (deg) that counts as PERFECT. Inclusive. */
  readonly perfectHalfWindowDeg: number;
  /** Max |offset from sector centre| (deg) that counts as HIT. Inclusive. */
  readonly hitHalfWindowDeg: number;

  readonly startLives: number;
  /** Ring rotation speed at session start, deg/s (clockwise). */
  readonly startSpeedDegPerSec: number;
  /** Speed added after every successful shot (HIT or PERFECT), deg/s. */
  readonly speedStepDegPerSec: number;
  readonly maxSpeedDegPerSec: number;

  readonly scoreHit: number;
  readonly scorePerfect: number;

  /** Inputs within this many ms of the last accepted input are ignored. */
  readonly inputLockMs: number;

  /**
   * Ring rotation (deg, clockwise) at session start. Default 235° places the
   * first target's (mint, sector 0) centre 80° counter-clockwise of the
   * shooting direction: it enters the hit window after 0.5 s and is centred
   * after 1.0 s at the starting speed.
   */
  readonly initialRingAngleDeg: number;
  /** Colour id of the first target (0 = mint). */
  readonly firstTargetIndex: number;

  /**
   * Largest simulation step for a single frame / input extrapolation (ms).
   * Protects against large rotation jumps after backgrounding or hitches.
   */
  readonly maxStepMs: number;
  /** Max age (ms) of an input timestamp we will rewind the ring to. */
  readonly maxInputRewindMs: number;
}

export const DEFAULT_CONFIG: GameConfig = Object.freeze({
  ring: Object.freeze({ sectorCount: 4, sectorArc: 80, gapArc: 10 }),
  perfectHalfWindowDeg: 10,
  hitHalfWindowDeg: 40,
  startLives: 3,
  startSpeedDegPerSec: 80,
  speedStepDegPerSec: 5,
  maxSpeedDegPerSec: 240,
  scoreHit: 10,
  scorePerfect: 20,
  inputLockMs: 180,
  initialRingAngleDeg: 235,
  firstTargetIndex: 0,
  maxStepMs: 100,
  maxInputRewindMs: 150,
});

/** Throws with a readable message if the config is internally inconsistent. */
export function validateConfig(c: GameConfig): void {
  const errors: string[] = [];
  const { sectorCount, sectorArc, gapArc } = c.ring;
  if (!Number.isInteger(sectorCount) || sectorCount < 1) errors.push('ring.sectorCount');
  if (Math.abs(sectorCount * (sectorArc + gapArc) - 360) > 1e-9) errors.push('ring must cover 360°');
  if (!(c.perfectHalfWindowDeg >= 0)) errors.push('perfectHalfWindowDeg');
  if (!(c.hitHalfWindowDeg >= c.perfectHalfWindowDeg)) errors.push('hitHalfWindowDeg < perfect');
  if (c.hitHalfWindowDeg > sectorArc / 2) errors.push('hitHalfWindowDeg exceeds sector half-arc');
  if (!Number.isInteger(c.startLives) || c.startLives < 1) errors.push('startLives');
  if (!(c.startSpeedDegPerSec > 0)) errors.push('startSpeedDegPerSec');
  if (!(c.speedStepDegPerSec >= 0)) errors.push('speedStepDegPerSec');
  if (!(c.maxSpeedDegPerSec >= c.startSpeedDegPerSec)) errors.push('maxSpeedDegPerSec');
  if (!(c.scoreHit >= 0) || !(c.scorePerfect >= 0)) errors.push('score values');
  if (!(c.inputLockMs >= 0)) errors.push('inputLockMs');
  if (!Number.isInteger(c.firstTargetIndex) || c.firstTargetIndex < 0 || c.firstTargetIndex >= sectorCount) {
    errors.push('firstTargetIndex');
  }
  if (!(c.maxStepMs > 0)) errors.push('maxStepMs');
  if (!(c.maxInputRewindMs >= 0)) errors.push('maxInputRewindMs');
  if (errors.length) throw new Error(`Invalid GameConfig: ${errors.join(', ')}`);
}

export type ConfigOverrides = Partial<Omit<GameConfig, 'ring'>> & { ring?: Partial<RingConfig> };

/**
 * Merges overrides (e.g. a future remote JSON) onto defaults and validates.
 * Unknown keys are ignored by the type system; values are not coerced.
 */
export function resolveConfig(overrides: ConfigOverrides = {}, base: GameConfig = DEFAULT_CONFIG): GameConfig {
  const merged: GameConfig = {
    ...base,
    ...overrides,
    ring: { ...base.ring, ...overrides.ring },
  };
  validateConfig(merged);
  return merged;
}
