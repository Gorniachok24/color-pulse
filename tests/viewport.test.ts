import { describe, expect, it } from 'vitest';
import { computeCanvasSize, MAX_PIXEL_RATIO } from '../src/core/viewport';
import { computeLayout } from '../src/core/layout';

describe('computeCanvasSize', () => {
  it('renders at physical resolution on a dpr-3 iPhone and zooms back to CSS size', () => {
    const s = computeCanvasSize(390, 763, 3);
    expect(s).toMatchObject({ width: 1170, height: 2289, pixelRatio: 3 });
    expect(s.width * s.zoom).toBeCloseTo(390);
  });

  it('caps the pixel ratio', () => {
    expect(computeCanvasSize(400, 800, 4).pixelRatio).toBe(MAX_PIXEL_RATIO);
  });

  it('falls back to dpr 1 and minimum 1px for invalid input', () => {
    expect(computeCanvasSize(0, -5, Number.NaN)).toMatchObject({ width: 1, height: 1, zoom: 1 });
  });
});

describe('computeLayout', () => {
  it('keeps the ring fully on screen and stacks elements top-to-bottom', () => {
    for (const [w, h] of [[1170, 2289], [750, 1334], [2048, 1536], [320, 480]] as const) {
      const L = computeLayout(w, h);
      const outer = L.ringRadius + L.ringThickness;
      expect(L.centerX - outer).toBeGreaterThan(0);
      expect(L.centerX + outer).toBeLessThan(w);
      expect(L.titleY).toBeLessThan(L.ringY - outer);
      expect(L.ringY + outer).toBeLessThan(L.counterY);
      expect(L.counterY).toBeLessThan(L.instructionY);
      expect(L.instructionY).toBeLessThan(h);
    }
  });
});
