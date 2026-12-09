/**
 * Balance profiles loaded from external JSON (public/config/<profile>.json).
 *
 * Pure: parsing, strict validation and mapping onto GameConfig. No network,
 * no Phaser, no DOM. Gameplay formulas stay in session.ts / shot.ts; this
 * module only supplies numbers, and `toGameConfig()` goes through the same
 * `resolveConfig()` + `validateConfig()` as everything else.
 */
import { DEFAULT_CONFIG, resolveConfig, type GameConfig } from './config';

export const BALANCE_SCHEMA_VERSION = 1;

export const PROFILE_IDS = ['classic', 'relax', 'hardcore'] as const;
export type ProfileId = (typeof PROFILE_IDS)[number];
export const DEFAULT_PROFILE: ProfileId = 'classic';

/** The balance values a JSON file may set — the existing GameConfig names. */
export interface BalanceValues {
  readonly startLives: number;
  readonly startSpeedDegPerSec: number;
  readonly speedStepDegPerSec: number;
  readonly maxSpeedDegPerSec: number;
  readonly scoreHit: number;
  readonly scorePerfect: number;
  readonly perfectHalfWindowDeg: number;
  readonly hitHalfWindowDeg: number;
  readonly inputLockMs: number;
}

export interface BalanceFile {
  readonly schemaVersion: number;
  readonly configId: string;
  readonly profile: ProfileId;
  readonly description?: string;
  readonly balance: BalanceValues;
}

interface FieldRule {
  readonly min: number;
  readonly max: number;
  readonly integer: boolean;
  readonly unit: string;
  readonly description: string;
}

/**
 * Practical safe ranges for the current implementation (see docs/CONFIG.md):
 * - lives ≤ 5: the HUD row of hearts is laid out for at most 5.
 * - speeds ≤ 360 °/s: one full turn per second; with maxStepMs = 100 a frame
 *   never moves the ring more than 36°, less than half a sector.
 * - tolerances: HIT ≤ 40° = half of an 80° sector, so a HIT can never land
 *   in a gap; PERFECT must be strictly narrower than HIT.
 * - inputLockMs ≤ 500: longer locks swallow intentional taps at max speed.
 */
export const BALANCE_RULES: Readonly<Record<keyof BalanceValues, FieldRule>> = {
  startLives: { min: 1, max: 5, integer: true, unit: 'lives', description: 'Hearts at session start' },
  startSpeedDegPerSec: { min: 20, max: 360, integer: false, unit: '°/s', description: 'Initial ring speed' },
  speedStepDegPerSec: { min: 0, max: 30, integer: false, unit: '°/s', description: 'Speed added per HIT/PERFECT' },
  maxSpeedDegPerSec: { min: 20, max: 360, integer: false, unit: '°/s', description: 'Speed cap' },
  scoreHit: { min: 0, max: 1000, integer: true, unit: 'points', description: 'Points for a HIT' },
  scorePerfect: { min: 0, max: 1000, integer: true, unit: 'points', description: 'Points for a PERFECT' },
  perfectHalfWindowDeg: {
    min: 1,
    max: 20,
    integer: false,
    unit: '° from sector centre',
    description: 'PERFECT tolerance (±)',
  },
  hitHalfWindowDeg: {
    min: 5,
    max: 40,
    integer: false,
    unit: '° from sector centre',
    description: 'HIT tolerance (±)',
  },
  inputLockMs: { min: 0, max: 500, integer: true, unit: 'ms', description: 'Ignore taps this soon after a shot' },
};

const FIELDS = Object.keys(BALANCE_RULES) as (keyof BalanceValues)[];
const TOP_LEVEL = new Set(['schemaVersion', 'configId', 'profile', 'description', 'balance']);
const CONFIG_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;

export type ValidationResult = { ok: true; value: BalanceFile } | { ok: false; errors: string[] };

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function isProfileId(v: unknown): v is ProfileId {
  return typeof v === 'string' && (PROFILE_IDS as readonly string[]).includes(v);
}

/**
 * Strict validation of an untrusted, already JSON-parsed value. Rejects the
 * file as a whole on any problem: no partial merge with defaults.
 */
export function validateBalanceFile(input: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isObject(input)) return { ok: false, errors: ['root must be an object'] };

  for (const k of Object.keys(input)) if (!TOP_LEVEL.has(k)) errors.push(`unknown field "${k}"`);

  if (input.schemaVersion !== BALANCE_SCHEMA_VERSION) {
    errors.push(`unsupported schemaVersion ${JSON.stringify(input.schemaVersion)} (expected ${BALANCE_SCHEMA_VERSION})`);
  }
  if (typeof input.configId !== 'string' || !CONFIG_ID.test(input.configId)) {
    errors.push('configId must be 1–64 chars [a-z0-9._-]');
  }
  if (!isProfileId(input.profile)) errors.push(`profile must be one of ${PROFILE_IDS.join('/')}`);
  if (input.description !== undefined && (typeof input.description !== 'string' || input.description.length > 200)) {
    errors.push('description must be a string ≤ 200 chars');
  }

  const b = input.balance;
  if (!isObject(b)) {
    errors.push('balance must be an object');
  } else {
    for (const k of Object.keys(b)) {
      if (!(k in BALANCE_RULES)) errors.push(`unknown field "balance.${k}"`);
    }
    for (const k of FIELDS) {
      const r = BALANCE_RULES[k];
      const v = b[k];
      if (v === undefined) errors.push(`missing balance.${k}`);
      else if (typeof v !== 'number') errors.push(`balance.${k} must be a number`);
      else if (!Number.isFinite(v)) errors.push(`balance.${k} must be finite`);
      else if (r.integer && !Number.isInteger(v)) errors.push(`balance.${k} must be an integer`);
      else if (v < r.min || v > r.max) errors.push(`balance.${k}=${v} outside ${r.min}…${r.max}`);
    }
    if (errors.length === 0) {
      const v = b as unknown as BalanceValues;
      if (v.startSpeedDegPerSec > v.maxSpeedDegPerSec) errors.push('startSpeedDegPerSec > maxSpeedDegPerSec');
      if (v.perfectHalfWindowDeg >= v.hitHalfWindowDeg) errors.push('perfectHalfWindowDeg must be < hitHalfWindowDeg');
      const halfSector = DEFAULT_CONFIG.ring.sectorArc / 2;
      if (v.hitHalfWindowDeg > halfSector) errors.push(`hitHalfWindowDeg exceeds sector half-arc ${halfSector}°`);
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, value: input as unknown as BalanceFile };
}

/** Maps validated balance values onto a frozen GameConfig (geometry etc. from base). */
export function toGameConfig(values: BalanceValues, base: GameConfig = DEFAULT_CONFIG): GameConfig {
  const picked = Object.fromEntries(FIELDS.map((k) => [k, values[k]])) as unknown as BalanceValues;
  return Object.freeze(resolveConfig(picked, base));
}

/** Bundled Classic values, derived from DEFAULT_CONFIG (single source of truth). */
export const BUNDLED_CLASSIC: BalanceFile = Object.freeze({
  schemaVersion: BALANCE_SCHEMA_VERSION,
  configId: 'classic-bundled',
  profile: 'classic',
  balance: Object.freeze(
    Object.fromEntries(FIELDS.map((k) => [k, DEFAULT_CONFIG[k]])) as unknown as BalanceValues,
  ),
});

/** Allowlisted profile from a raw `?profile=` value; anything else → classic. */
export function resolveProfileId(raw: string | null): { id: ProfileId; unknown: string | null } {
  if (raw === null || raw === '') return { id: DEFAULT_PROFILE, unknown: null };
  const v = raw.trim().toLowerCase();
  return isProfileId(v) ? { id: v, unknown: null } : { id: DEFAULT_PROFILE, unknown: raw.slice(0, 32) };
}

export const BALANCE_FIELDS: readonly (keyof BalanceValues)[] = FIELDS;
