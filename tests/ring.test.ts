import { describe, expect, it } from 'vitest';
import {
  buildSectors,
  DEFAULT_RING,
  normalizeDeg,
  sectorAtLocalAngle,
  sectorAtWorldAngle,
  toScreenRadians,
  validateRing,
} from '../src/core/ring';

describe('normalizeDeg', () => {
  it('wraps angles into [0, 360)', () => {
    expect(normalizeDeg(0)).toBe(0);
    expect(normalizeDeg(360)).toBe(0);
    expect(normalizeDeg(450)).toBe(90);
    expect(normalizeDeg(-10)).toBe(350);
    expect(normalizeDeg(-720)).toBe(0);
  });
});

describe('buildSectors (GDD: four 80° sectors with 10° gaps)', () => {
  const sectors = buildSectors(DEFAULT_RING);

  it('creates four 80° sectors', () => {
    expect(sectors).toHaveLength(4);
    for (const s of sectors) expect(s.end - s.start).toBe(80);
  });

  it('separates every pair of neighbours by a 10° gap, including the wrap-around', () => {
    for (let i = 0; i < sectors.length; i++) {
      const cur = sectors[i]!;
      const next = sectors[(i + 1) % sectors.length]!;
      expect(normalizeDeg(next.start - cur.end)).toBe(10);
    }
  });

  it('centres sector 0 on 45°', () => {
    expect(sectors[0]).toEqual({ index: 0, start: 5, end: 85, center: 45 });
  });

  it('rejects configurations that do not cover exactly 360°', () => {
    expect(() => validateRing({ sectorCount: 4, sectorArc: 80, gapArc: 5 })).toThrow();
    expect(() => validateRing({ sectorCount: 0, sectorArc: 80, gapArc: 10 })).toThrow();
  });
});

describe('sector lookup', () => {
  it('returns the sector index inside a sector and null inside a gap', () => {
    expect(sectorAtLocalAngle(45)).toBe(0);
    expect(sectorAtLocalAngle(135)).toBe(1);
    expect(sectorAtLocalAngle(225)).toBe(2);
    expect(sectorAtLocalAngle(315)).toBe(3);
    expect(sectorAtLocalAngle(0)).toBeNull(); // gap straddling 0°
    expect(sectorAtLocalAngle(359)).toBeNull();
    expect(sectorAtLocalAngle(90)).toBeNull();
  });

  it('treats sector start as inclusive and end as exclusive', () => {
    expect(sectorAtLocalAngle(5)).toBe(0);
    expect(sectorAtLocalAngle(85)).toBeNull();
  });

  it('accounts for ring rotation when looking up the upward direction', () => {
    // Unrotated: "up" (0°) is in the gap between sector 3 and sector 0.
    expect(sectorAtWorldAngle(0, 0)).toBeNull();
    // Rotate the ring clockwise by 315°: sector 0's centre (45°) is now at 0°.
    expect(sectorAtWorldAngle(0, 315)).toBe(0);
    // Rotate by -45° (same as 315°) — must give the same answer.
    expect(sectorAtWorldAngle(0, -45)).toBe(0);
    // Rotate so sector 2's centre (225°) sits at the top.
    expect(sectorAtWorldAngle(0, 135)).toBe(2);
  });
});

describe('toScreenRadians', () => {
  it('maps 0° (up) to -π/2 and 90° (right) to 0 in Phaser screen space', () => {
    expect(toScreenRadians(0)).toBeCloseTo(-Math.PI / 2);
    expect(toScreenRadians(90)).toBeCloseTo(0);
    expect(toScreenRadians(180)).toBeCloseTo(Math.PI / 2);
  });
});
