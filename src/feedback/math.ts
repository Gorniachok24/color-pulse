/** Small pure helpers used by the renderer; unit-tested. */

/**
 * How many particles a new burst may emit so that the total stays within
 * `cap`. Never negative; never more than requested.
 */
export function allocateParticles(requested: number, alive: number, cap: number): number {
  const free = Math.max(0, Math.floor(cap) - Math.max(0, Math.floor(alive)));
  return Math.max(0, Math.min(Math.floor(requested), free));
}

/** Integer shown by a count-up animation at progress p ∈ [0,1] (ease-out cubic). */
export function countUpValue(target: number, p: number): number {
  const t = Math.min(1, Math.max(0, p));
  const eased = 1 - (1 - t) ** 3;
  return t >= 1 ? target : Math.floor(target * eased);
}

/** Linear interpolation of a [min, max] range by r ∈ [0,1]. */
export function lerpRange([min, max]: readonly [number, number], r: number): number {
  return min + (max - min) * Math.min(1, Math.max(0, r));
}

/**
 * Attack/recovery envelope at time t (ms): rises 0→1 over `attackMs`
 * (ease-out), then falls 1→0 over `recoveryMs` (ease-in). 0 outside.
 */
export function attackRecovery(t: number, attackMs: number, recoveryMs: number): number {
  if (t <= 0) return 0;
  if (t < attackMs) {
    const u = t / attackMs;
    return 1 - (1 - u) * (1 - u);
  }
  const v = (t - attackMs) / recoveryMs;
  if (v >= 1) return 0;
  return 1 - v * v;
}
