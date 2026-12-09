import { describe, expect, it } from 'vitest';
import {
  FEEDBACK,
  gameOverFinishMs,
  resolveFeedback,
  validateFeedback,
  type FeedbackConfig,
} from '../src/feedback/config';
import { allocateParticles, countUpValue, lerpRange } from '../src/feedback/math';

describe('feedback config — CP-003 spec values', () => {
  it('is internally valid', () => {
    expect(() => validateFeedback(FEEDBACK)).not.toThrow();
  });

  it('idle breathing: 1.00 → 1.07, 1400 ms cycle', () => {
    expect(FEEDBACK.idle).toMatchObject({ scaleMax: 1.07, cycleMs: 1400 });
  });

  it('tap squash to 0.90, ~120 ms total', () => {
    expect(FEEDBACK.tap.squashScale).toBe(0.9);
    expect(FEEDBACK.tap.squashMs + FEEDBACK.tap.recoverMs).toBe(120);
  });

  it('HIT: pulse 1.12 (60/160 ms), 24 particles 2–6 px, 100–260 px/s, 350–650 ms', () => {
    expect(FEEDBACK.hit.pulse).toEqual({ scale: 1.12, attackMs: 60, recoveryMs: 160 });
    expect(FEEDBACK.hit.particles).toEqual({ count: 24, sizePx: [2, 6], speedPx: [100, 260], lifeMs: [350, 650] });
  });

  it('PERFECT: pulse 1.20 (60/220 ms), 48 particles 2–8 px, 150–380 px/s, 450–850 ms, wave on', () => {
    expect(FEEDBACK.perfect.pulse).toEqual({ scale: 1.2, attackMs: 60, recoveryMs: 220 });
    expect(FEEDBACK.perfect.particles).toEqual({ count: 48, sizePx: [2, 8], speedPx: [150, 380], lifeMs: [450, 850] });
    expect(FEEDBACK.perfect.wave.enabled).toBe(true);
  });

  it('PERFECT is clearly stronger than HIT', () => {
    expect(FEEDBACK.perfect.pulse.scale).toBeGreaterThan(FEEDBACK.hit.pulse.scale);
    expect(FEEDBACK.perfect.particles.count).toBe(2 * FEEDBACK.hit.particles.count);
  });

  it('MISS: vignette 40/260 ms, shake 100 ms at 3–5 px', () => {
    expect(FEEDBACK.miss.vignetteAttackMs).toBe(40);
    expect(FEEDBACK.miss.vignetteFadeMs).toBe(260);
    expect(FEEDBACK.miss.shakeMs).toBe(100);
    expect(FEEDBACK.miss.shakePx).toBeGreaterThanOrEqual(3);
    expect(FEEDBACK.miss.shakePx).toBeLessThanOrEqual(5);
  });

  it('floating text lasts 550–750 ms', () => {
    expect(FEEDBACK.floatingText.durationMs).toBeGreaterThanOrEqual(550);
    expect(FEEDBACK.floatingText.durationMs).toBeLessThanOrEqual(750);
  });

  it('Game Over timeline: 0 / 100 / 250 / 500 / 700 ms, finished by 1100 ms', () => {
    const g = FEEDBACK.gameOver;
    expect([g.dimAtMs, g.titleAtMs, g.scoreAtMs, g.comboAtMs, g.buttonAtMs]).toEqual([0, 100, 250, 500, 700]);
    expect(gameOverFinishMs(FEEDBACK)).toBeLessThanOrEqual(1100);
  });

  it('caps simultaneous particles at 150 and every burst fits', () => {
    expect(FEEDBACK.particles.maxActive).toBe(150);
    const worstCase = FEEDBACK.perfect.particles.count + FEEDBACK.gameOver.confetti.count;
    expect(worstCase).toBeLessThanOrEqual(FEEDBACK.particles.maxActive);
  });

  it('defines all four procedural sounds; PERFECT has 2–3 notes', () => {
    const s = FEEDBACK.audio.sounds;
    expect(Object.keys(s).sort()).toEqual(['gameOver', 'hit', 'miss', 'perfect']);
    expect(s.perfect.length).toBeGreaterThanOrEqual(2);
    expect(s.perfect.length).toBeLessThanOrEqual(3);
    // MISS is low, HIT/PERFECT are bright.
    expect(s.miss[0]!.freq).toBeLessThan(300);
    expect(Math.max(...s.perfect.map((t) => t.freq))).toBeGreaterThan(s.hit[0]!.freq);
  });

  it('rejects inconsistent configs', () => {
    const late: FeedbackConfig = { ...FEEDBACK, gameOver: { ...FEEDBACK.gameOver, buttonAtMs: 1000 } };
    expect(() => validateFeedback(late)).toThrow(/endMs/);
    const unordered: FeedbackConfig = { ...FEEDBACK, gameOver: { ...FEEDBACK.gameOver, titleAtMs: 600 } };
    expect(() => validateFeedback(unordered)).toThrow(/order/);
    const huge: FeedbackConfig = {
      ...FEEDBACK,
      hit: { ...FEEDBACK.hit, particles: { ...FEEDBACK.hit.particles, count: 500 } },
    };
    expect(() => validateFeedback(huge)).toThrow(/maxActive/);
  });
});

describe('reduced motion', () => {
  const rm = resolveFeedback(FEEDBACK, { reducedMotion: true });

  it('returns the base config unchanged when not requested', () => {
    expect(resolveFeedback(FEEDBACK, { reducedMotion: false })).toBe(FEEDBACK);
  });

  it('reduces shake, flash, particles, pulses, breathing and disables the wave', () => {
    expect(rm.miss.shakePx).toBeLessThan(FEEDBACK.miss.shakePx);
    expect(rm.miss.vignetteAlpha).toBeLessThan(FEEDBACK.miss.vignetteAlpha);
    expect(rm.hit.particles.count).toBeLessThan(FEEDBACK.hit.particles.count);
    expect(rm.perfect.particles.count).toBeLessThan(FEEDBACK.perfect.particles.count);
    expect(rm.gameOver.confetti.count).toBeLessThan(FEEDBACK.gameOver.confetti.count);
    expect(rm.hit.pulse.scale).toBeLessThan(FEEDBACK.hit.pulse.scale);
    expect(rm.hit.pulse.scale).toBeGreaterThan(1);
    expect(rm.idle.scaleMax).toBeLessThan(FEEDBACK.idle.scaleMax);
    expect(rm.perfect.wave.enabled).toBe(false);
  });

  it('keeps timings and stays valid', () => {
    expect(rm.floatingText).toEqual(FEEDBACK.floatingText);
    expect(rm.hit.pulse.attackMs).toBe(FEEDBACK.hit.pulse.attackMs);
    expect(() => validateFeedback(rm)).not.toThrow();
    expect(rm.perfect.particles.count).toBeLessThan(rm.hit.particles.count * 3);
  });
});

describe('feedback math', () => {
  it('allocateParticles respects the global cap', () => {
    expect(allocateParticles(24, 0, 150)).toBe(24);
    expect(allocateParticles(48, 120, 150)).toBe(30);
    expect(allocateParticles(48, 150, 150)).toBe(0);
    expect(allocateParticles(48, 200, 150)).toBe(0);
    expect(allocateParticles(-3, 0, 150)).toBe(0);
  });

  it('allocating repeatedly never exceeds the cap', () => {
    let alive = 0;
    for (let i = 0; i < 20; i++) alive += allocateParticles(48, alive, 150);
    expect(alive).toBe(150);
  });

  it('countUpValue goes from 0 to the exact target, monotonically', () => {
    expect(countUpValue(390, 0)).toBe(0);
    expect(countUpValue(390, 1)).toBe(390);
    expect(countUpValue(390, 2)).toBe(390);
    let prev = -1;
    for (let p = 0; p <= 1; p += 0.05) {
      const v = countUpValue(390, p);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(Number.isInteger(v)).toBe(true);
      prev = v;
    }
  });

  it('lerpRange clamps', () => {
    expect(lerpRange([2, 6], 0.5)).toBe(4);
    expect(lerpRange([2, 6], -1)).toBe(2);
    expect(lerpRange([2, 6], 9)).toBe(6);
  });
});

describe('attackRecovery envelope', () => {
  it('peaks exactly at the end of the attack and returns to 0 after recovery', async () => {
    const { attackRecovery } = await import('../src/feedback/math');
    expect(attackRecovery(0, 60, 160)).toBe(0);
    expect(attackRecovery(30, 60, 160)).toBeGreaterThan(0.5);
    expect(attackRecovery(60, 60, 160)).toBe(1);
    expect(attackRecovery(140, 60, 160)).toBeGreaterThan(0);
    expect(attackRecovery(140, 60, 160)).toBeLessThan(1);
    expect(attackRecovery(220, 60, 160)).toBe(0);
    expect(attackRecovery(5000, 60, 160)).toBe(0);
  });
});

describe('heart shape', () => {
  it('is centred, symmetric and has the requested width', async () => {
    const { heartPoints, HEART_ASPECT } = await import('../src/feedback/heart');
    const pts = heartPoints(20, 64);
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(20, 0);
    expect(Math.max(...xs) + Math.min(...xs)).toBeCloseTo(0, 6);
    expect(Math.max(...ys) + Math.min(...ys)).toBeCloseTo(0, 0);
    expect(HEART_ASPECT).toBeGreaterThan(0.8);
    expect(HEART_ASPECT).toBeLessThan(1.1);
    // Tip at the bottom (t = π), notch at the top centre (t = 0) below the lobes.
    const tip = pts[32]!;
    const notch = pts[0]!;
    expect(tip.x).toBeCloseTo(0, 6);
    expect(tip.y).toBeCloseTo(Math.max(...ys), 6);
    expect(notch.y).toBeGreaterThan(Math.min(...ys));
  });
});

describe('life-loss (heart break) config', () => {
  it('matches the CP-004A spec', () => {
    const l = FEEDBACK.lifeLoss;
    expect(l.swellScale).toBeCloseTo(2.4);
    expect(l.swellMs).toBe(80);
    expect(l.breakAtMs).toBe(140);
    expect(l.particles.count).toBe(64);
    expect(l.totalMs).toBe(850);
    expect(l.glowAlpha).toBeCloseTo(0.45);
    expect(l.breakAtMs + l.particles.lifeMs[1]).toBeLessThanOrEqual(850);
    expect(l.particles.count).toBeLessThanOrEqual(FEEDBACK.particles.maxActive);
  });

  it('is softened by reduced motion and validated', () => {
    const r = resolveFeedback(FEEDBACK, { reducedMotion: true });
    expect(r.lifeLoss.particles.count).toBeLessThan(FEEDBACK.lifeLoss.particles.count);
    expect(r.lifeLoss.particles.count).toBeGreaterThan(0);
    expect(r.lifeLoss.swellScale).toBeLessThan(FEEDBACK.lifeLoss.swellScale);
    expect(r.lifeLoss.swellScale).toBeGreaterThan(1);
    expect(() => validateFeedback(r)).not.toThrow();
    expect(() =>
      validateFeedback({ ...FEEDBACK, lifeLoss: { ...FEEDBACK.lifeLoss, totalMs: 300 } }),
    ).toThrow(/outlive/);
    expect(() =>
      validateFeedback({ ...FEEDBACK, lifeLoss: { ...FEEDBACK.lifeLoss, swellMs: 200 } }),
    ).toThrow(/swellMs/);
  });
});
