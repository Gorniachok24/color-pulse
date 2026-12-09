import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, resolveConfig, validateConfig } from '../src/core/config';

describe('config', () => {
  it('defaults match the CP-002 specification', () => {
    expect(DEFAULT_CONFIG).toMatchObject({
      ring: { sectorCount: 4, sectorArc: 80, gapArc: 10 },
      perfectHalfWindowDeg: 10,
      hitHalfWindowDeg: 40,
      startLives: 3,
      startSpeedDegPerSec: 80,
      speedStepDegPerSec: 5,
      maxSpeedDegPerSec: 240,
      scoreHit: 10,
      scorePerfect: 20,
      inputLockMs: 180,
    });
    expect(() => validateConfig(DEFAULT_CONFIG)).not.toThrow();
  });

  it('merges partial overrides (future remote JSON) and validates them', () => {
    const c = resolveConfig({ startLives: 5, ring: { gapArc: 10 } });
    expect(c.startLives).toBe(5);
    expect(c.ring.sectorArc).toBe(80);
    expect(() => resolveConfig({ hitHalfWindowDeg: 5 })).toThrow(/hitHalfWindowDeg/);
    expect(() => resolveConfig({ maxSpeedDegPerSec: 10 })).toThrow(/maxSpeed/);
    expect(() => resolveConfig({ ring: { gapArc: 20 } })).toThrow(/360/);
  });
});
