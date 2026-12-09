/**
 * Aggregation of synthetic session results. Pure functions; null marks a
 * metric that has no observations.
 *
 * Percentiles: linear interpolation between closest ranks on the sorted
 * sample (Hyndman–Fan type 7, the spreadsheet PERCENTILE.INC default):
 * h = (n − 1)·p, value = x[⌊h⌋] + (h − ⌊h⌋)·(x[⌊h⌋+1] − x[⌊h⌋]).
 */
import type { GameConfig } from '../core/config';
import type { Outcome } from '../core/shot';
import type { SessionResult, Termination } from './runner';

export interface Summary {
  readonly n: number;
  readonly mean: number | null;
  readonly median: number | null;
  readonly p10: number | null;
  readonly p90: number | null;
}

export function percentile(sorted: readonly number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  const a = sorted[lo] as number;
  const b = sorted[Math.min(lo + 1, sorted.length - 1)] as number;
  return a + (h - lo) * (b - a);
}

export function summarize(values: readonly number[]): Summary {
  const n = values.length;
  if (n === 0) return { n, mean: null, median: null, p10: null, p90: null };
  const sorted = [...values].sort((x, y) => x - y);
  let sum = 0;
  for (const v of sorted) sum += v;
  return { n, mean: sum / n, median: percentile(sorted, 0.5), p10: percentile(sorted, 0.1), p90: percentile(sorted, 0.9) };
}

const ratio = (num: number, den: number): number | null => (den > 0 ? num / den : null);

/** Half-open pre-shot speed bands, °/s: [lo, hi). */
export const SPEED_BANDS: readonly { readonly label: string; readonly lo: number; readonly hi: number }[] = [
  { label: '<80', lo: Number.NEGATIVE_INFINITY, hi: 80 },
  { label: '80-119', lo: 80, hi: 120 },
  { label: '120-159', lo: 120, hi: 160 },
  { label: '160-199', lo: 160, hi: 200 },
  { label: '200-239', lo: 200, hi: 240 },
  { label: '240+', lo: 240, hi: Number.POSITIVE_INFINITY },
];

export function speedBandIndex(speed: number): number {
  return SPEED_BANDS.findIndex((b) => speed >= b.lo && speed < b.hi);
}

export interface BandStats {
  readonly band: string;
  readonly shots: number;
  readonly hit: number;
  readonly perfect: number;
  readonly miss: number;
  readonly accuracy: number | null;
  readonly perfectRate: number | null;
  readonly missRate: number | null;
}

export interface CellAggregate {
  readonly sessions: number;
  readonly terminations: Readonly<Record<Termination, number>>;
  readonly gameOverRate: number | null;
  readonly censoredRate: number | null;
  readonly observedDurationMs: Summary;
  readonly completedDurationMs: Summary;
  readonly naturalEnd30to60sRate: number | null;
  readonly score: Summary;
  readonly bestCombo: Summary;
  readonly attempted: number;
  readonly accepted: number;
  readonly rejected: number;
  readonly locked: number;
  readonly hit: number;
  readonly perfect: number;
  readonly miss: number;
  readonly wrongColourMiss: number;
  readonly gapMiss: number;
  readonly accuracy: number | null;
  readonly perfectRate: number | null;
  readonly missRate: number | null;
  readonly lockedInputRate: number | null;
  readonly capReachRate: number | null;
  readonly timeToFirstMissMs: Summary;
  readonly timeToCapMs: Summary;
  readonly maxSpeed: Summary;
  readonly interShotMs: Summary;
  readonly speedBands: readonly BandStats[];
}

export function aggregate(results: readonly SessionResult[]): CellAggregate {
  const terminations: Record<Termination, number> = { gameover: 0, 'time-limit': 0, 'attempt-limit': 0 };
  const observed: number[] = [];
  const completed: number[] = [];
  const scores: number[] = [];
  const combos: number[] = [];
  const firstMiss: number[] = [];
  const toCap: number[] = [];
  const maxSpeeds: number[] = [];
  const intervals: number[] = [];
  const band = SPEED_BANDS.map(() => ({ shots: 0, hit: 0, perfect: 0, miss: 0 }));
  let attempted = 0, accepted = 0, rejected = 0, locked = 0, hit = 0, perfect = 0, miss = 0, wrong = 0, gap = 0, natural = 0, capped = 0;

  for (const r of results) {
    terminations[r.termination] += 1;
    observed.push(r.durationMs);
    if (r.termination === 'gameover') {
      completed.push(r.durationMs);
      if (r.durationMs >= 30_000 && r.durationMs <= 60_000) natural += 1;
    }
    scores.push(r.score);
    combos.push(r.bestCombo);
    maxSpeeds.push(r.maxSpeed);
    if (r.firstMissMs !== null) firstMiss.push(r.firstMissMs);
    if (r.capReachedMs !== null) {
      capped += 1;
      toCap.push(r.capReachedMs);
    }
    for (const v of r.interShotMs) intervals.push(v);
    attempted += r.attempted;
    accepted += r.accepted;
    rejected += r.rejected;
    locked += r.locked;
    hit += r.hit;
    perfect += r.perfect;
    miss += r.miss;
    wrong += r.wrongColour;
    gap += r.gap;
    r.shotSpeeds.forEach((s, i) => {
      const b = band[speedBandIndex(s)];
      if (!b) return;
      const o = r.shotOutcomes[i] as Outcome;
      b.shots += 1;
      b[o] += 1;
    });
  }
  const n = results.length;
  return {
    sessions: n,
    terminations,
    gameOverRate: ratio(terminations.gameover, n),
    censoredRate: ratio(terminations['time-limit'] + terminations['attempt-limit'], n),
    observedDurationMs: summarize(observed),
    completedDurationMs: summarize(completed),
    naturalEnd30to60sRate: ratio(natural, n),
    score: summarize(scores),
    bestCombo: summarize(combos),
    attempted,
    accepted,
    rejected,
    locked,
    hit,
    perfect,
    miss,
    wrongColourMiss: wrong,
    gapMiss: gap,
    accuracy: ratio(hit + perfect, accepted),
    perfectRate: ratio(perfect, accepted),
    missRate: ratio(miss, accepted),
    lockedInputRate: ratio(locked, attempted),
    capReachRate: ratio(capped, n),
    timeToFirstMissMs: summarize(firstMiss),
    timeToCapMs: summarize(toCap),
    maxSpeed: summarize(maxSpeeds),
    interShotMs: summarize(intervals),
    speedBands: SPEED_BANDS.map((b, i) => {
      const s = band[i] as { shots: number; hit: number; perfect: number; miss: number };
      return {
        band: b.label,
        ...s,
        accuracy: ratio(s.hit + s.perfect, s.shots),
        perfectRate: ratio(s.perfect, s.shots),
        missRate: ratio(s.miss, s.shots),
      };
    }),
  };
}

/** Invariant violations for one session (empty = consistent). Needs a traced result. */
export function checkInvariants(r: SessionResult, config: GameConfig): string[] {
  const v: string[] = [];
  if (r.accepted !== r.hit + r.perfect + r.miss) v.push('accepted ≠ HIT + PERFECT + MISS');
  if (r.attempted !== r.accepted + r.rejected) v.push('attempted ≠ accepted + rejected');
  if (r.score !== r.hit * config.scoreHit + r.perfect * config.scorePerfect) v.push('score ≠ configured scoring');
  if (r.livesLeft !== Math.max(0, config.startLives - r.miss)) v.push('lives ≠ start − misses');
  if (r.maxSpeed > config.maxSpeedDegPerSec) v.push('speed above cap');
  if ((r.termination === 'gameover') !== (r.livesLeft === 0)) v.push('Game Over ⇎ zero lives');
  if (r.wrongColour + r.gap !== r.miss) v.push('miss reasons ≠ misses');
  if (r.shots) {
    let combo = 0, best = 0, prev = Number.NEGATIVE_INFINITY;
    r.shots.forEach((s, i) => {
      combo = s.outcome === 'miss' ? 0 : combo + 1;
      best = Math.max(best, combo);
      if (s.speedAfter > config.maxSpeedDegPerSec || s.speedBefore > config.maxSpeedDegPerSec) v.push(`shot ${i}: speed above cap`);
      if (!Number.isFinite(s.timeMs) || s.timeMs <= prev) v.push(`shot ${i}: non-monotonic time`);
      if (s.lives === 0 && i !== r.shots!.length - 1) v.push(`shot ${i}: accepted shot after Game Over`);
      prev = s.timeMs;
    });
    if (best !== r.bestCombo) v.push('best combo ≠ shot history');
  }
  if (r.clock) {
    let prev = Number.NEGATIVE_INFINITY;
    for (const t of r.clock) {
      if (!Number.isFinite(t) || t < prev) {
        v.push('virtual clock not finite/monotonic');
        break;
      }
      prev = t;
    }
  }
  return v;
}
