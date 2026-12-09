/**
 * Experiment runner, deterministic report and CLI argument handling.
 * The report contains no wall-clock or host data; volatile metadata is
 * produced separately by scripts/simulate.mjs.
 */
import { BALANCE_FIELDS } from '../core/balance';
import { DEFAULT_MODEL_IDS, getPlayerModel, type PlayerModel } from './players';
import { aggregate, checkInvariants, SPEED_BANDS, type CellAggregate } from './metrics';
import { loadProfiles, type LoadedProfile } from './profiles';
import { DEFAULT_LIMITS, DEFAULT_TIME_STEP_MS, runSession, type SessionResult } from './runner';
import { sessionStreams } from './rng';

export const REPORT_SCHEMA = 'color-pulse-simulation-report';
export const REPORT_VERSION = 1;
export const SIMULATOR_VERSION = '1.0.0';

export interface ExperimentOptions {
  readonly baseSeed: number;
  readonly sessions: number;
  readonly profiles: readonly string[];
  readonly models: readonly string[];
  readonly timeStepMs: number;
  readonly maxDurationMs: number;
  readonly maxAttempts: number;
}

export const DEFAULT_EXPERIMENT: ExperimentOptions = Object.freeze({
  baseSeed: 42,
  sessions: 1000,
  profiles: ['classic', 'relax', 'hardcore'],
  models: [...DEFAULT_MODEL_IDS],
  timeStepMs: DEFAULT_TIME_STEP_MS,
  maxDurationMs: DEFAULT_LIMITS.maxDurationMs,
  maxAttempts: DEFAULT_LIMITS.maxAttempts,
});

export const METRIC_DEFINITIONS: Readonly<Record<string, string>> = Object.freeze({
  observedDurationMs: 'Virtual time from start to Game Over, or to the limit for censored sessions (capped at maxDurationMs).',
  completedDurationMs: 'Duration of sessions that ended in Game Over only.',
  naturalEnd30to60sRate: 'Share of all sessions ending in Game Over with 30 000 ≤ duration ≤ 60 000 ms.',
  accuracy: '(HIT + PERFECT) / accepted shots, pooled over all sessions of the cell.',
  perfectRate: 'PERFECT / accepted shots, pooled.',
  missRate: 'MISS / accepted shots, pooled.',
  lockedInputRate: 'Inputs rejected by the input lock / attempted gameplay inputs, pooled.',
  gameOverRate: 'Sessions ending in Game Over / sessions.',
  censoredRate: 'Sessions ending at time-limit or attempt-limit / sessions (censored, not losses).',
  capReachRate: 'Sessions whose speed reached maxSpeedDegPerSec / sessions.',
  timeToFirstMissMs: 'Conditional on sessions with ≥1 MISS (n = sample count).',
  timeToCapMs: 'Conditional on sessions that reached the speed cap (n = sample count).',
  interShotMs: 'Intervals between consecutive accepted shots, pooled.',
  speedBands: 'Accepted shots grouped by pre-shot speed, half-open intervals [lo, hi) °/s.',
  percentiles: 'Linear interpolation, Hyndman–Fan type 7; null when no observations.',
});

export interface CellResult {
  readonly profile: string;
  readonly model: string;
  readonly invariantViolations: number;
  readonly metrics: CellAggregate;
}

export interface ExperimentReport {
  readonly schema: string;
  readonly reportVersion: number;
  readonly simulatorVersion: string;
  readonly baseSeed: number;
  readonly sessionsPerCell: number;
  readonly seedDerivation: string;
  readonly timeStepMs: number;
  readonly limits: { readonly maxDurationMs: number; readonly maxAttempts: number };
  readonly models: readonly PlayerModel[];
  readonly profiles: readonly {
    readonly id: string;
    readonly configId: string;
    readonly schemaVersion: number;
    readonly balance: Readonly<Record<string, number>>;
    readonly effectiveConfig: unknown;
  }[];
  readonly speedBands: readonly string[];
  readonly metricDefinitions: Readonly<Record<string, string>>;
  readonly cells: readonly CellResult[];
}

function validateOptions(o: ExperimentOptions): void {
  const intIn = (v: number, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi;
  if (!intIn(o.baseSeed, 0, 0xffffffff)) throw new Error('seed must be an integer 0…4294967295');
  if (!intIn(o.sessions, 1, 100_000)) throw new Error('sessions must be an integer 1…100000');
  if (!intIn(o.maxAttempts, 1, 100_000)) throw new Error('maxAttempts must be an integer 1…100000');
  if (!(o.maxDurationMs > 0 && Number.isFinite(o.maxDurationMs))) throw new Error('maxDurationMs must be positive');
  if (o.profiles.length === 0 || o.models.length === 0) throw new Error('select at least one profile and one model');
}

export function runCell(profile: LoadedProfile, model: PlayerModel, o: ExperimentOptions, sessionIndex?: number): SessionResult[] {
  const out: SessionResult[] = [];
  const from = sessionIndex ?? 0;
  const to = sessionIndex === undefined ? o.sessions : sessionIndex + 1;
  for (let i = from; i < to; i++) {
    const s = sessionStreams(o.baseSeed, i);
    out.push(
      runSession(profile.config, model, s.game, s.player, {
        timeStepMs: o.timeStepMs,
        maxDurationMs: o.maxDurationMs,
        maxAttempts: o.maxAttempts,
        trace: sessionIndex !== undefined,
      }),
    );
  }
  return out;
}

/** Rounds floats so the JSON stays readable; deterministic for identical inputs. */
function round(value: unknown): unknown {
  if (typeof value === 'number') return Number.isInteger(value) ? value : Math.round(value * 1e4) / 1e4;
  if (Array.isArray(value)) return value.map(round);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, round(v)]));
  return value;
}

export function runExperiment(texts: Readonly<Record<string, string | undefined>>, o: ExperimentOptions = DEFAULT_EXPERIMENT): ExperimentReport {
  validateOptions(o);
  const profiles = loadProfiles(o.profiles, texts);
  const models = o.models.map(getPlayerModel);
  const cells: CellResult[] = [];
  for (const p of profiles) {
    for (const m of models) {
      const results: SessionResult[] = [];
      let violations = 0;
      for (let i = 0; i < o.sessions; i++) {
        const s = sessionStreams(o.baseSeed, i);
        // Traced so that every session's invariants are checked; the trace is dropped afterwards.
        const r = runSession(p.config, m, s.game, s.player, { timeStepMs: o.timeStepMs, maxDurationMs: o.maxDurationMs, maxAttempts: o.maxAttempts, trace: true });
        if (checkInvariants(r, p.config).length) violations += 1;
        const { shots: _s, clock: _c, ...lean } = r;
        results.push(lean);
      }
      cells.push({ profile: p.id, model: m.id, invariantViolations: violations, metrics: aggregate(results) });
    }
  }
  return round({
    schema: REPORT_SCHEMA,
    reportVersion: REPORT_VERSION,
    simulatorVersion: SIMULATOR_VERSION,
    baseSeed: o.baseSeed,
    sessionsPerCell: o.sessions,
    seedDerivation:
      'session seed = deriveSeed(baseSeed, sessionIndex); game stream = mulberry32(deriveSeed(sessionSeed, 1)); player stream = mulberry32(deriveSeed(sessionSeed, 2)); deriveSeed(p, l) = fmix32(p ^ fmix32(l + 0x9E3779B9)). Session i uses the same seeds in every profile × model cell.',
    timeStepMs: o.timeStepMs,
    limits: { maxDurationMs: o.maxDurationMs, maxAttempts: o.maxAttempts },
    models,
    profiles: profiles.map((p) => ({
      id: p.id,
      configId: p.file.configId,
      schemaVersion: p.file.schemaVersion,
      balance: Object.fromEntries(BALANCE_FIELDS.map((k) => [k, p.config[k]])),
      effectiveConfig: p.config,
    })),
    speedBands: SPEED_BANDS.map((b) => b.label),
    metricDefinitions: METRIC_DEFINITIONS,
    cells,
  }) as ExperimentReport;
}

const fmt = (v: number | null | undefined, d = 0): string => (v === null || v === undefined ? '—' : v.toFixed(d));
const pct = (v: number | null | undefined): string => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(1)}%`);

/** Compact comparison table (Markdown). */
export function formatTable(r: ExperimentReport): string {
  const head = '| Profile | Model | GameOver | Censored | Completed dur. median s (P10–P90) | Score median (P10–P90) | Best combo median | Accuracy | PERFECT | Cap reached | 30–60 s end | Violations |';
  const sep = '|---|---|---:|---:|---|---|---:|---:|---:|---:|---:|---:|';
  const rows = r.cells.map((c) => {
    const m = c.metrics;
    const d = m.completedDurationMs;
    return `| ${c.profile} | ${c.model} | ${pct(m.gameOverRate)} | ${pct(m.censoredRate)} | ${fmt(d.median === null ? null : d.median / 1000, 1)} (${fmt(d.p10 === null ? null : d.p10 / 1000, 1)}–${fmt(d.p90 === null ? null : d.p90 / 1000, 1)}) | ${fmt(m.score.median)} (${fmt(m.score.p10)}–${fmt(m.score.p90)}) | ${fmt(m.bestCombo.median)} | ${pct(m.accuracy)} | ${pct(m.perfectRate)} | ${pct(m.capReachRate)} | ${pct(m.naturalEnd30to60sRate)} | ${c.invariantViolations} |`;
  });
  return [head, sep, ...rows].join('\n');
}

export interface CliArgs {
  readonly options: ExperimentOptions;
  readonly replay: number | null;
  readonly out: string | null;
}

/** Parses `--seed N --sessions N --profile a,b --model a,b --quick --replay I --out DIR`. */
export function parseArgs(argv: readonly string[]): CliArgs {
  let o: { -readonly [K in keyof ExperimentOptions]: ExperimentOptions[K] } = { ...DEFAULT_EXPERIMENT };
  let replay: number | null = null;
  let out: string | null = null;
  const list = (v: string) => v.split(',').map((s) => s.trim()).filter(Boolean);
  const num = (flag: string, v: string | undefined): number => {
    const n = Number(v);
    if (v === undefined || v.trim() === '' || !Number.isFinite(n)) throw new Error(`${flag} needs a number`);
    return n;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    switch (a) {
      case '--seed': o.baseSeed = num(a, next()); break;
      case '--sessions': o.sessions = num(a, next()); break;
      case '--profile': o.profiles = list(next()); break;
      case '--model': o.models = list(next()); break;
      case '--quick': o.sessions = 50; break;
      case '--replay': replay = num(a, next()); break;
      case '--out': out = next(); break;
      default: throw new Error(`unknown argument ${a}`);
    }
  }
  if (replay !== null) {
    if (o.profiles.length !== 1 || o.models.length !== 1) throw new Error('--replay needs exactly one --profile and one --model');
    if (!Number.isInteger(replay) || replay < 0) throw new Error('--replay needs a session index ≥ 0');
    o = { ...o, sessions: Math.max(o.sessions, replay + 1) };
  }
  validateOptions(o);
  return { options: o, replay, out };
}

/** Single-session trace for replay: same seed derivation as the experiment. */
export function replaySession(texts: Readonly<Record<string, string | undefined>>, o: ExperimentOptions, index: number) {
  const [profile] = loadProfiles(o.profiles.slice(0, 1), texts);
  const model = getPlayerModel(o.models[0] as string);
  const [r] = runCell(profile as LoadedProfile, model, o, index);
  const { clock: _c, ...rest } = r as SessionResult;
  return round({
    schema: 'color-pulse-simulation-trace',
    simulatorVersion: SIMULATOR_VERSION,
    profile: profile?.id,
    configId: profile?.file.configId,
    model,
    baseSeed: o.baseSeed,
    sessionIndex: index,
    sessionSeed: sessionStreams(o.baseSeed, index).seed,
    invariantViolations: checkInvariants(r as SessionResult, (profile as LoadedProfile).config),
    ...rest,
  });
}

/** CLI entry used by scripts/simulate.mjs. Returns files to write and text to print. */
export function main(argv: readonly string[], texts: Readonly<Record<string, string | undefined>>): { files: Record<string, string>; text: string } {
  const args = parseArgs(argv);
  if (args.replay !== null) {
    const trace = replaySession(texts, args.options, args.replay);
    const name = `trace-${args.options.profiles[0]}-${args.options.models[0]}-${args.options.baseSeed}-${args.replay}.json`;
    return { files: { [name]: JSON.stringify(trace, null, 2) + '\n' }, text: `trace written: ${name}` };
  }
  const report = runExperiment(texts, args.options);
  return { files: { 'report.json': JSON.stringify(report, null, 2) + '\n', 'table.md': formatTable(report) + '\n' }, text: formatTable(report) };
}
