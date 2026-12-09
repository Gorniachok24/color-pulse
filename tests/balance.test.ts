import { describe, expect, it } from 'vitest';
import {
  BALANCE_RULES,
  BUNDLED_CLASSIC,
  resolveProfileId,
  toGameConfig,
  validateBalanceFile,
} from '../src/core/balance';
import { DEFAULT_CONFIG } from '../src/core/config';
import { GameSession } from '../src/core/session';

/** Deep-clones the bundled classic file and applies a mutation. */
function variant(mutate: (o: Record<string, unknown> & { balance: Record<string, unknown> }) => void): unknown {
  const o = JSON.parse(JSON.stringify(BUNDLED_CLASSIC));
  mutate(o);
  return o;
}
const errorsOf = (v: unknown) => {
  const r = validateBalanceFile(v);
  return r.ok ? [] : r.errors;
};

/** Accepted Classic baseline (CP-002, accepted in v0.1.0–v0.2.0). */
const ACCEPTED_CLASSIC = {
  startLives: 3,
  startSpeedDegPerSec: 80,
  speedStepDegPerSec: 5,
  maxSpeedDegPerSec: 240,
  scoreHit: 10,
  scorePerfect: 20,
  perfectHalfWindowDeg: 10,
  hitHalfWindowDeg: 40,
  inputLockMs: 180,
};

/** CP-004 experimental profiles (fixtures; the shipped JSON may be retuned). */
const PROFILE_TABLE = {
  relax: { ...ACCEPTED_CLASSIC, startLives: 5, startSpeedDegPerSec: 45, speedStepDegPerSec: 2, maxSpeedDegPerSec: 120 },
  hardcore: { ...ACCEPTED_CLASSIC, startLives: 2, startSpeedDegPerSec: 120, speedStepDegPerSec: 10, maxSpeedDegPerSec: 320 },
};

describe('Classic regression', () => {
  it('bundled fallback and DEFAULT_CONFIG are the accepted Classic balance', () => {
    expect(BUNDLED_CLASSIC.balance).toEqual(ACCEPTED_CLASSIC);
    expect(toGameConfig(BUNDLED_CLASSIC.balance)).toEqual(DEFAULT_CONFIG);
  });

  it('the CP-004 profile table is valid within the safe ranges', () => {
    for (const [id, balance] of Object.entries(PROFILE_TABLE)) {
      expect(errorsOf({ schemaVersion: 1, configId: `${id}-v1`, profile: id, balance }), id).toEqual([]);
    }
  });
});

describe('validateBalanceFile', () => {
  it('accepts the bundled classic defaults', () => {
    expect(errorsOf(BUNDLED_CLASSIC)).toEqual([]);
  });

  it('rejects non-objects and malformed roots', () => {
    for (const v of [null, 42, 'x', [], undefined]) expect(validateBalanceFile(v).ok).toBe(false);
    expect(errorsOf(variant((o) => void (o.balance = [] as never)))).toContain('balance must be an object');
  });

  it('rejects missing fields', () => {
    expect(errorsOf(variant((o) => delete o.balance.startLives))).toContain('missing balance.startLives');
    expect(errorsOf(variant((o) => delete o.configId)).join()).toMatch(/configId/);
    expect(errorsOf(variant((o) => delete o.schemaVersion)).join()).toMatch(/schemaVersion/);
  });

  it('rejects wrong types and non-finite numbers', () => {
    expect(errorsOf(variant((o) => void (o.balance.startSpeedDegPerSec = '80')))).toContain(
      'balance.startSpeedDegPerSec must be a number',
    );
    expect(errorsOf(variant((o) => void (o.balance.scoreHit = Number.NaN)))).toContain('balance.scoreHit must be finite');
    expect(errorsOf(variant((o) => void (o.balance.maxSpeedDegPerSec = Infinity)))).toContain(
      'balance.maxSpeedDegPerSec must be finite',
    );
    expect(errorsOf(variant((o) => void (o.balance.inputLockMs = null)))).toContain('balance.inputLockMs must be a number');
  });

  it('rejects fractional integers and out-of-range values', () => {
    expect(errorsOf(variant((o) => void (o.balance.startLives = 2.5)))).toContain('balance.startLives must be an integer');
    expect(errorsOf(variant((o) => void (o.balance.scorePerfect = 20.5)))).toContain(
      'balance.scorePerfect must be an integer',
    );
    expect(errorsOf(variant((o) => void (o.balance.startLives = 6))).join()).toMatch(/startLives=6 outside 1…5/);
    expect(errorsOf(variant((o) => void (o.balance.startLives = 0))).join()).toMatch(/outside/);
    expect(errorsOf(variant((o) => void (o.balance.speedStepDegPerSec = -1))).join()).toMatch(/outside/);
    expect(errorsOf(variant((o) => void (o.balance.maxSpeedDegPerSec = 5000))).join()).toMatch(/outside/);
    expect(errorsOf(variant((o) => void (o.balance.inputLockMs = 2000))).join()).toMatch(/outside/);
  });

  it('accepts every range boundary', () => {
    for (const [k, r] of Object.entries(BALANCE_RULES)) {
      for (const v of [r.min, r.max]) {
        const file = variant((o) => {
          o.balance[k] = v;
          // keep cross-field rules satisfied while probing a single field
          if (k === 'startSpeedDegPerSec') o.balance.maxSpeedDegPerSec = 360;
          if (k === 'maxSpeedDegPerSec') o.balance.startSpeedDegPerSec = 20;
          if (k === 'perfectHalfWindowDeg') o.balance.hitHalfWindowDeg = 40;
          if (k === 'hitHalfWindowDeg') o.balance.perfectHalfWindowDeg = 1;
        });
        expect(errorsOf(file), `${k}=${v}`).toEqual([]);
      }
    }
  });

  it('rejects unsupported schema versions and bad identifiers', () => {
    expect(errorsOf(variant((o) => void (o.schemaVersion = 2))).join()).toMatch(/unsupported schemaVersion 2/);
    expect(errorsOf(variant((o) => void (o.schemaVersion = '1'))).join()).toMatch(/unsupported schemaVersion/);
    expect(errorsOf(variant((o) => void (o.configId = 'Bad Id!'))).join()).toMatch(/configId/);
    expect(errorsOf(variant((o) => void (o.profile = 'insane'))).join()).toMatch(/profile must be/);
  });

  it('rejects unknown fields (typo protection)', () => {
    expect(errorsOf(variant((o) => void (o.balance.startLife = 3)))).toContain('unknown field "balance.startLife"');
    expect(errorsOf(variant((o) => void (o.url = 'https://evil.example')))).toContain('unknown field "url"');
  });

  it('applies cross-field rules', () => {
    expect(
      errorsOf(
        variant((o) => {
          o.balance.startSpeedDegPerSec = 200;
          o.balance.maxSpeedDegPerSec = 150;
        }),
      ),
    ).toContain('startSpeedDegPerSec > maxSpeedDegPerSec');
    expect(errorsOf(variant((o) => void (o.balance.perfectHalfWindowDeg = 20)))).toEqual([]);
    expect(
      errorsOf(
        variant((o) => {
          o.balance.perfectHalfWindowDeg = 15;
          o.balance.hitHalfWindowDeg = 15;
        }),
      ),
    ).toContain('perfectHalfWindowDeg must be < hitHalfWindowDeg');
  });

  it('keeps HIT tolerance inside the sector so a gap can never score', () => {
    expect(BALANCE_RULES.hitHalfWindowDeg.max).toBeLessThanOrEqual(DEFAULT_CONFIG.ring.sectorArc / 2);
    expect(errorsOf(variant((o) => void (o.balance.hitHalfWindowDeg = 41))).join()).toMatch(/hitHalfWindowDeg/);
  });

  it('caps lives at what the hearts HUD lays out (5)', () => {
    expect(BALANCE_RULES.startLives.max).toBe(5);
  });
});

describe('profiles and session config', () => {
  it('resolves only allowlisted profile names, defaulting to classic', () => {
    expect(resolveProfileId(null)).toEqual({ id: 'classic', unknown: null });
    expect(resolveProfileId('')).toEqual({ id: 'classic', unknown: null });
    expect(resolveProfileId('relax')).toEqual({ id: 'relax', unknown: null });
    expect(resolveProfileId('HardCore')).toEqual({ id: 'hardcore', unknown: null });
    expect(resolveProfileId('https://evil.example/x.json')).toEqual({
      id: 'classic',
      unknown: 'https://evil.example/x.json',
    });
    expect(resolveProfileId('../../secrets')).toEqual({ id: 'classic', unknown: '../../secrets' });
  });

  it('produces a frozen config that restarts reuse unchanged', () => {
    const config = toGameConfig(PROFILE_TABLE.relax);
    expect(Object.isFrozen(config)).toBe(true);
    expect(() => {
      (config as { startLives: number }).startLives = 99;
    }).toThrow();
    const s = new GameSession(config, () => 0);
    s.start(0);
    expect(s.snapshot().lives).toBe(5);
    expect(s.snapshot().speedDegPerSec).toBe(45);
    s.restart(1000);
    expect(s.config).toBe(config);
    expect(s.snapshot().lives).toBe(5);
    expect(s.snapshot().speedDegPerSec).toBe(45);
  });
});
