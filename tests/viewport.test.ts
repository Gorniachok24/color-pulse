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

  it('keeps the HUD and shooting indicator above the ring and clear of each other', () => {
    for (const [w, h] of [[1170, 2289], [750, 1334], [2048, 1536], [320, 480]] as const) {
      const L = computeLayout(w, h);
      const ringTop = L.ringY - L.ringRadius - L.ringThickness * 1.3;
      expect(L.scoreY).toBeLessThan(L.livesY);
      expect(L.livesY + L.lifeRadius).toBeLessThan(L.feedbackY);
      expect(L.feedbackY).toBeLessThan(L.indicatorY - L.indicatorSize);
      // Floating text band: below the lives, above the indicator, with room to rise.
      expect(L.feedbackTopY).toBeGreaterThan(L.livesY + L.lifeRadius);
      expect(L.feedbackY - L.feedbackSize).toBeGreaterThan(L.feedbackTopY);
      expect(L.feedbackY + L.feedbackSize).toBeLessThan(L.indicatorY - L.indicatorSize);
      // Sound toggle sits top-right, inside the screen, clear of the centred score.
      expect(L.soundX + L.soundSize / 2).toBeLessThan(w);
      expect(L.soundX - L.soundSize / 2).toBeGreaterThan(L.centerX + L.scoreSize * 1.2);
      expect(L.indicatorY).toBeLessThan(ringTop);
      expect(L.buttonY + L.buttonHeight / 2).toBeLessThan(h);
      expect(L.buttonWidth).toBeLessThan(w);
    }
  });
});

describe('lives HUD fits every balance profile', () => {
  it('lays out up to 5 hearts (BALANCE_RULES max) without overlap', async () => {
    const { BALANCE_RULES } = await import('../src/core/balance');
    const n = BALANCE_RULES.startLives.max;
    // iPhone SE, iPhone 13, small Android, tablet landscape (CSS px × dpr irrelevant: layout is proportional)
    for (const [w, h] of [[320, 568], [390, 664], [360, 640], [1024, 768]] as const) {
      const L = computeLayout(w, h);
      const glow = L.heartWidth * 1.35; // drawLives glow
      const left = L.centerX - ((n - 1) / 2) * L.lifeSpacing - glow / 2;
      const right = L.centerX + ((n - 1) / 2) * L.lifeSpacing + glow / 2;
      expect(glow).toBeLessThan(L.lifeSpacing); // neighbours never touch
      expect(left).toBeGreaterThan(L.centerX - (L.unit * 100) / 2); // inside the column
      expect(right).toBeLessThan(L.soundX - L.soundSize); // clear of the sound toggle
      expect(L.livesY - glow / 2).toBeGreaterThan(L.scoreY + L.scoreSize * 0.45); // below the score
      expect(L.livesY + glow / 2).toBeLessThan(L.feedbackTopY); // above floating text band
    }
  });
});
