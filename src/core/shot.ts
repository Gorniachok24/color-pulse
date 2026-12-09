/**
 * Shot evaluation — pure function of the captured ring angle and target.
 *
 * Conventions (see ring.ts): degrees, 0° = up = shooting direction,
 * clockwise positive. With ring rotation R, the ring-local angle under the
 * shooting direction is (0 − R).
 */
import type { GameConfig } from './config';
import { normalizeDeg } from './ring';

export type Outcome = 'perfect' | 'hit' | 'miss';
export type MissReason = 'wrong-color' | 'gap';

export interface ShotEvaluation {
  readonly outcome: Outcome;
  /** Sector under the shooting direction, or null when it points at a gap. */
  readonly sectorIndex: number | null;
  /** Signed offset (deg) of the shooting direction from the nearest sector centre, in (-slot/2, slot/2]. */
  readonly offsetDeg: number;
  readonly missReason: MissReason | null;
}

/** Tolerance for floating-point noise at the inclusive window edges. */
const EPS = 1e-9;

/** Ring-local angle that currently sits under the shooting direction. */
export function localAngleUnderShooter(ringAngleDeg: number): number {
  return normalizeDeg(-ringAngleDeg);
}

/**
 * Nearest sector to a ring-local angle and the signed offset from its centre.
 * Sector i is centred at i·slot + slot/2 (45°, 135°, 225°, 315° by default).
 */
export function nearestSector(localAngle: number, config: GameConfig): { index: number; offsetDeg: number } {
  const { sectorCount, sectorArc, gapArc } = config.ring;
  const slot = sectorArc + gapArc;
  const a = normalizeDeg(localAngle);
  const index = Math.floor(a / slot) % sectorCount;
  const offsetDeg = a - (index * slot + slot / 2);
  return { index, offsetDeg };
}

export function evaluateShot(ringAngleDeg: number, targetIndex: number, config: GameConfig): ShotEvaluation {
  const { index, offsetDeg } = nearestSector(localAngleUnderShooter(ringAngleDeg), config);
  const dist = Math.abs(offsetDeg);

  if (dist > config.hitHalfWindowDeg + EPS) {
    return { outcome: 'miss', sectorIndex: null, offsetDeg, missReason: 'gap' };
  }
  if (index !== targetIndex) {
    return { outcome: 'miss', sectorIndex: index, offsetDeg, missReason: 'wrong-color' };
  }
  const outcome: Outcome = dist <= config.perfectHalfWindowDeg + EPS ? 'perfect' : 'hit';
  return { outcome, sectorIndex: index, offsetDeg, missReason: null };
}
