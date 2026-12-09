import { describe, expect, it } from 'vitest';
import { BALANCE_FIELDS } from '../src/core/balance';
import { DEFAULT_CONFIG } from '../src/core/config';
import { DEFAULT_EXPERIMENT, formatTable, parseArgs, replaySession, runExperiment, type ExperimentOptions } from '../src/simulation/experiment';
import { aggregate, checkInvariants, percentile, speedBandIndex, summarize } from '../src/simulation/metrics';
import { getPlayerModel, validatePlayerModel, type PlayerModel } from '../src/simulation/players';
import { loadProfile, loadProfiles } from '../src/simulation/profiles';
import { deriveSeed, mulberry32, normal, sessionStreams } from '../src/simulation/rng';
import { runScripted, runSession, type SessionResult } from '../src/simulation/runner';

const raw = import.meta.glob<string>('../public/config/*.json', { eager: true, query: '?raw', import: 'default' });
const TEXTS: Record<string, string> = Object.fromEntries(
  Object.entries(raw).map(([p, t]) => [p.replace(/^.*\/(\w+)\.json$/, '$1'), t]),
);
const classic = loadProfile('classic', TEXTS).config;
const hardcore = loadProfile('hardcore', TEXTS).config;
const oracle = getPlayerModel('oracle');
const never = () => 0;

function session(config = classic, model: PlayerModel = getPlayerModel('intermediate'), seed = 42, i = 0, opts = {}) {
  const s = sessionStreams(seed, i);
  return runSession(config, model, s.game, s.player, { trace: true, ...opts });
}

describe('seeded RNG', () => {
  it('is reproducible and in [0, 1)', () => {
    const a = mulberry32(7), b = mulberry32(7);
    const xs = Array.from({ length: 1000 }, () => a());
    expect(xs).toEqual(Array.from({ length: 1000 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });
  it('derives independent game and player streams per session', () => {
    const s = sessionStreams(42, 0);
    const g = Array.from({ length: 50 }, () => s.game());
    const p = Array.from({ length: 50 }, () => s.player());
    expect(g).not.toEqual(p);
    expect(sessionStreams(42, 0).seed).not.toBe(sessionStreams(42, 1).seed);
    expect(sessionStreams(43, 0).seed).not.toBe(sessionStreams(42, 0).seed);
    expect(deriveSeed(42, 1)).toBe(deriveSeed(42, 1));
  });
  it('draws finite normals with roughly zero mean and unit variance', () => {
    const r = mulberry32(1);
    const xs = Array.from({ length: 20000 }, () => normal(r));
    expect(xs.every(Number.isFinite)).toBe(true);
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
    expect(Math.abs(mean)).toBeLessThan(0.03);
    expect(Math.abs(sd - 1)).toBeLessThan(0.03);
  });
});

describe('session runner', () => {
  it('gives identical results for identical inputs', () => {
    expect(session(classic, getPlayerModel('beginner'), 9, 3)).toEqual(session(classic, getPlayerModel('beginner'), 9, 3));
  });

  it('advances the virtual clock in 16 ms steps with an exact final substep', () => {
    const r = runScripted(classic, [1000], never, { trace: true });
    const clock = r.clock as number[];
    expect(clock[0]).toBe(16);
    expect(clock.at(-2)).toBe(992);
    expect(clock.at(-1)).toBe(1000);
    for (let i = 1; i < clock.length; i++) expect(clock[i]! - clock[i - 1]!).toBeLessThanOrEqual(16);
    expect(r.shots?.[0]?.timeMs).toBe(1000);
  });

  it('never steps further than config.maxStepMs', () => {
    const r = runScripted(classic, [1000], never, { trace: true, timeStepMs: 500 });
    const clock = r.clock as number[];
    for (let i = 1; i < clock.length; i++) expect(clock[i]! - clock[i - 1]!).toBeLessThanOrEqual(classic.maxStepMs);
  });

  it('Classic Oracle scores its first PERFECT at ~1000 ms', () => {
    const r = session(classic, oracle, 42, 0, { maxAttempts: 1 });
    const first = r.shots?.[0];
    expect(first?.outcome).toBe('perfect');
    expect(first?.timeMs).toBeCloseTo(1000, 6);
    expect(Math.abs(first?.offsetDeg ?? 99)).toBeLessThan(1e-6);
  });

  it('Oracle reaches the speed cap without losing a life', () => {
    for (const cfg of [classic, hardcore]) {
      const r = session(cfg, oracle, 42, 0);
      expect(r.miss).toBe(0);
      expect(r.livesLeft).toBe(cfg.startLives);
      expect(r.capReachedMs).not.toBeNull();
      expect(r.maxSpeed).toBe(cfg.maxSpeedDegPerSec);
      expect(r.termination).not.toBe('gameover');
    }
  });

  it('ends with each termination reason', () => {
    const go = session(hardcore, getPlayerModel('beginner'), 42, 0);
    expect(go.termination).toBe('gameover');
    expect(go.livesLeft).toBe(0);
    const tl = session(classic, oracle, 42, 0, { maxDurationMs: 5000 });
    expect(tl.termination).toBe('time-limit');
    expect(tl.durationMs).toBe(5000);
    expect(tl.shots?.every((s) => s.timeMs <= 5000)).toBe(true);
    const al = session(classic, oracle, 42, 0, { maxAttempts: 5 });
    expect(al.termination).toBe('attempt-limit');
    expect(al.attempted).toBe(5);
  });

  it('respects the input lock: models never tap into it', () => {
    for (const id of ['beginner', 'intermediate', 'expert', 'oracle']) {
      const r = session(classic, getPlayerModel(id), 42, 1);
      expect(r.locked).toBe(0);
      expect(r.shots?.every((s, i, a) => i === 0 || s.timeMs - a[i - 1]!.timeMs >= classic.inputLockMs)).toBe(true);
    }
  });

  it('applies input-lock boundaries to rapid scripted taps', () => {
    expect(runScripted(classic, [179.999], never).locked).toBe(1); // start arms the lock
    expect(runScripted(classic, [180], never).accepted).toBe(1);
    const r = runScripted(classic, [500, 550, 679.999, 680], never);
    expect([r.accepted, r.locked, r.attempted]).toEqual([2, 2, 4]);
  });

  it('scripted runs report their real termination and honour the limits', () => {
    const end = runScripted(classic, [1000, 2000], never);
    expect([end.termination, end.durationMs, end.attempted]).toEqual(['script-end', 2000, 2]);
    const tl = runScripted(classic, [1000, 6000, 7000], never, { maxDurationMs: 5000, trace: true });
    expect([tl.termination, tl.durationMs, tl.attempted]).toEqual(['time-limit', 5000, 1]);
    expect(tl.clock?.at(-1)).toBe(5000);
    const al = runScripted(classic, [500, 550, 1000, 2000], never, { maxAttempts: 2 });
    expect([al.termination, al.attempted, al.durationMs]).toEqual(['attempt-limit', 2, 550]);
    expect(runScripted(classic, [], never).termination).toBe('script-end');
  });

  it('rejects every input after Game Over', () => {
    // Classic ring 235° → 80°/s: gaps sit under the shooter at 437.5, 1562.5, 2687.5 ms.
    const r = runScripted(classic, [437.5, 1562.5, 2687.5, 3000, 4000], never, { trace: true });
    expect([r.gap, r.miss, r.livesLeft, r.termination]).toEqual([3, 3, 0, 'gameover']);
    expect([r.accepted, r.rejected, r.durationMs]).toEqual([3, 2, 2687.5]);
    // Game Over wins over a later time limit; the post-Game-Over tap beyond the limit is not submitted.
    const g = runScripted(classic, [437.5, 1562.5, 2687.5, 9000], never, { maxDurationMs: 5000 });
    expect([g.termination, g.attempted]).toEqual(['gameover', 3]);
  });
});

describe('profiles and models', () => {
  it('loads all three shipped profiles; Classic matches the accepted baseline', () => {
    const ps = loadProfiles(['classic', 'relax', 'hardcore'], TEXTS);
    expect(ps.map((p) => p.file.configId)).toEqual(['classic-v1', 'relax-v1', 'hardcore-v1']);
    for (const k of BALANCE_FIELDS) expect(classic[k]).toBe(DEFAULT_CONFIG[k]);
  });

  it('rejects missing, malformed, invalid, mismatched and unknown profiles (no fallback)', () => {
    const bad = JSON.parse(TEXTS.classic!);
    bad.balance.startLives = 7;
    expect(() => loadProfile('classic', {})).toThrow(/missing/);
    expect(() => loadProfile('classic', { classic: '{' })).toThrow(/malformed/);
    expect(() => loadProfile('classic', { classic: JSON.stringify(bad) })).toThrow(/invalid/);
    expect(() => loadProfile('classic', { classic: TEXTS.relax })).toThrow(/declares/);
    expect(() => loadProfile('easy', TEXTS)).toThrow(/unknown profile/);
  });

  it('validates player model parameters', () => {
    const ok = getPlayerModel('expert');
    expect(() => validatePlayerModel({ ...ok, timingSigmaMs: Number.NaN })).toThrow(/finite/);
    expect(() => validatePlayerModel({ ...ok, preparationMs: Number.POSITIVE_INFINITY })).toThrow(/finite/);
    expect(() => validatePlayerModel({ ...ok, timingSigmaMs: -1 })).toThrow(/outside/);
    expect(() => validatePlayerModel({ ...ok, colourErrorRate: 1.5 })).toThrow(/outside/);
    expect(() => getPlayerModel('pro')).toThrow(/unknown/);
    expect(getPlayerModel('beginner')).toMatchObject({ timingSigmaMs: 250, preparationMs: 400, colourErrorRate: 0.1 });
  });
});

describe('metrics', () => {
  it('computes type-7 percentiles and empty summaries', () => {
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(percentile([10, 20], 0.1)).toBe(11);
    expect(percentile([], 0.5)).toBeNull();
    expect(summarize([])).toEqual({ n: 0, mean: null, median: null, p10: null, p90: null });
  });

  it('assigns half-open speed bands', () => {
    expect([79.999, 80, 119.999, 120, 159.9, 160, 239.9, 240, 320].map(speedBandIndex)).toEqual([0, 1, 1, 2, 2, 3, 4, 5, 5]);
  });

  it('handles an empty group with nulls', () => {
    const a = aggregate([]);
    expect(a.sessions).toBe(0);
    expect([a.accuracy, a.gameOverRate, a.lockedInputRate, a.completedDurationMs.median]).toEqual([null, null, null, null]);
    expect(a.speedBands.every((b) => b.shots === 0 && b.accuracy === null)).toBe(true);
  });

  it('treats limit-terminated sessions as censored, not completed', () => {
    const censored = session(classic, oracle, 42, 0, { maxDurationMs: 40_000 });
    const over = session(hardcore, getPlayerModel('beginner'), 42, 0);
    const a = aggregate([censored, over]);
    expect(a.censoredRate).toBe(0.5);
    expect(a.gameOverRate).toBe(0.5);
    expect(a.completedDurationMs.n).toBe(1);
    expect(a.completedDurationMs.median).toBe(over.durationMs);
    expect(a.observedDurationMs.n).toBe(2);
    expect(a.timeToFirstMissMs.n).toBe(1);
    expect(a.accepted).toBe(a.hit + a.perfect + a.miss);
    expect(a.speedBands.reduce((s, b) => s + b.shots, 0)).toBe(a.accepted);
  });

  it('detects invariant violations and finds none in model sessions', () => {
    for (const id of ['beginner', 'intermediate', 'expert', 'oracle']) {
      for (let i = 0; i < 20; i++) expect(checkInvariants(session(hardcore, getPlayerModel(id), 5, i), hardcore)).toEqual([]);
    }
    const r = session(classic, getPlayerModel('beginner'), 42, 0);
    const tampered: SessionResult = { ...r, score: r.score + 10, bestCombo: r.bestCombo + 1 };
    expect(checkInvariants(tampered, classic)).toEqual(expect.arrayContaining(['score ≠ configured scoring', 'best combo ≠ shot history']));
  });
});

describe('experiment and report', () => {
  const small: ExperimentOptions = { ...DEFAULT_EXPERIMENT, sessions: 15 };

  it('produces a stable deterministic report with no invariant violations', () => {
    const a = runExperiment(TEXTS, small);
    expect(JSON.stringify(runExperiment(TEXTS, small))).toBe(JSON.stringify(a));
    expect(a.cells).toHaveLength(9);
    expect(a.cells.every((c) => c.invariantViolations === 0 && c.metrics.sessions === 15)).toBe(true);
    expect(a.profiles.map((p) => p.configId)).toEqual(['classic-v1', 'relax-v1', 'hardcore-v1']);
    expect(JSON.stringify(a)).not.toMatch(/generatedAt|runtime/);
    expect(formatTable(a).split('\n')).toHaveLength(11);
    expect(JSON.stringify(runExperiment(TEXTS, { ...small, baseSeed: 7 }))).not.toBe(JSON.stringify(a));
  });

  it('replays a single session identically to the experiment', () => {
    const o = { ...DEFAULT_EXPERIMENT, profiles: ['classic'], models: ['beginner'], sessions: 4 };
    const t = replaySession(TEXTS, o, 3) as { score: number; durationMs: number; invariantViolations: string[] };
    const direct = session(classic, getPlayerModel('beginner'), 42, 3);
    expect([t.score, t.durationMs]).toEqual([direct.score, Math.round(direct.durationMs * 1e4) / 1e4]);
    expect(t.invariantViolations).toEqual([]);
  });

  it('parses CLI arguments strictly', () => {
    expect(parseArgs([]).options).toEqual(DEFAULT_EXPERIMENT);
    expect(parseArgs(['--quick', '--seed', '7', '--profile', 'relax', '--model', 'oracle']).options).toMatchObject({ sessions: 50, baseSeed: 7, profiles: ['relax'], models: ['oracle'] });
    expect(parseArgs(['--profile', 'classic', '--model', 'expert', '--replay', '12']).replay).toBe(12);
    expect(() => parseArgs(['--replay', '1'])).toThrow(/exactly one/);
    expect(() => parseArgs(['--seed', 'x'])).toThrow(/number/);
    expect(() => parseArgs(['--fast'])).toThrow(/unknown/);
  });
});
