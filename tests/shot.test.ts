import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG as C } from '../src/core/config';
import { evaluateShot, localAngleUnderShooter, nearestSector } from '../src/core/shot';
import { TARGET_COLORS } from '../src/core/palette';
import { angleFor } from './helpers';

describe('evaluateShot — all four target colours', () => {
  it.each([0, 1, 2, 3])('colour %i: centre is PERFECT, other colours are MISS (wrong-color)', (i) => {
    expect(evaluateShot(angleFor(i), i, C)).toMatchObject({ outcome: 'perfect', sectorIndex: i });
    for (const other of [0, 1, 2, 3].filter((x) => x !== i)) {
      expect(evaluateShot(angleFor(i), other, C)).toMatchObject({
        outcome: 'miss',
        missReason: 'wrong-color',
        sectorIndex: i,
      });
    }
  });

  it('uses mint, pink, yellow, violet in sector order', () => {
    expect(TARGET_COLORS.map((c) => c.name)).toEqual(['mint', 'pink', 'yellow', 'violet']);
  });
});

describe('evaluateShot — perfect / hit / gap boundaries', () => {
  it.each([
    [0, 'perfect'],
    [5, 'perfect'],
    [10, 'perfect'], // inclusive perfect edge
    [-10, 'perfect'],
    [10.01, 'hit'],
    [-10.01, 'hit'],
    [25, 'hit'],
    [40, 'hit'], // inclusive hit edge = sector edge
    [-40, 'hit'],
    [40.01, 'miss'], // gap
    [-40.01, 'miss'],
    [45, 'miss'], // middle of gap
  ] as const)('offset %s° → %s', (offset, outcome) => {
    const r = evaluateShot(angleFor(1, offset), 1, C);
    expect(r.outcome).toBe(outcome);
    if (outcome === 'miss') {
      expect(r.missReason).toBe('gap');
      expect(r.sectorIndex).toBeNull();
    }
  });

  it('reports the signed offset from the sector centre', () => {
    expect(evaluateShot(angleFor(2, 17), 2, C).offsetDeg).toBeCloseTo(17);
    expect(evaluateShot(angleFor(2, -17), 2, C).offsetDeg).toBeCloseTo(-17);
  });
});

describe('angle wraparound', () => {
  it('treats angles modulo 360 identically', () => {
    for (const k of [-3, -1, 0, 1, 5]) {
      expect(evaluateShot(angleFor(3, 3) + 360 * k, 3, C).outcome).toBe('perfect');
    }
  });

  it('handles the gap that straddles 0° (between violet and mint)', () => {
    // Local 0° is the centre of the violet→mint gap.
    expect(evaluateShot(0, 0, C)).toMatchObject({ outcome: 'miss', missReason: 'gap' });
    // Just inside mint (local 5°) and just inside violet (local 355°).
    expect(evaluateShot(-5, 0, C).outcome).toBe('hit');
    expect(evaluateShot(5, 3, C).outcome).toBe('hit'); // ring +5 → local 355
  });

  it('maps ring rotation to the local angle under the shooter', () => {
    expect(localAngleUnderShooter(0)).toBe(0);
    expect(localAngleUnderShooter(90)).toBe(270);
    expect(localAngleUnderShooter(-45)).toBe(45);
    expect(localAngleUnderShooter(720 + 10)).toBe(350);
  });

  it('nearestSector covers the full circle', () => {
    expect(nearestSector(0, C)).toEqual({ index: 0, offsetDeg: -45 });
    expect(nearestSector(359.5, C).index).toBe(3);
    expect(nearestSector(90, C)).toEqual({ index: 1, offsetDeg: -45 });
  });
});
