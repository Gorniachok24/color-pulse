import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG as C, resolveConfig, type ConfigOverrides } from '../src/core/config';
import { GameSession, type ShotAttempt, type ShotResult } from '../src/core/session';
import { angleFor, seqRng } from './helpers';

const LOCK = C.inputLockMs;
const FRAME = 16;

function ok(a: ShotAttempt): ShotResult {
  if (!a.accepted) throw new Error(`shot rejected: ${a.reason}`);
  return a;
}

/** Simulates frames of FRAME ms up to (and including) time t. */
function runTo(s: GameSession, from: number, t: number): void {
  for (let x = from + FRAME; x < t; x += FRAME) s.advanceTo(x);
  s.advanceTo(t);
}

/**
 * A PLAYING session (started at t=0) whose ring will be at exactly `angle`
 * when shot at t = LOCK (the first moment input is accepted).
 */
function playingAt(angle: number, rng = seqRng(0), overrides: ConfigOverrides = {}) {
  const speed = overrides.startSpeedDegPerSec ?? C.startSpeedDegPerSec;
  const initial = angle - (speed * LOCK) / 1000;
  const cfg = resolveConfig({ ...overrides, initialRingAngleDeg: ((initial % 360) + 360) % 360 });
  const s = new GameSession(cfg, rng);
  s.start(0);
  runTo(s, 0, LOCK);
  return s;
}

/** Advances frame by frame until `pred(ringAngle)` holds; returns that time. */
function waitUntil(s: GameSession, from: number, pred: (angle: number) => boolean): number {
  let t = from;
  for (let i = 0; i < 100_000; i++) {
    if (pred(s.angleAt(t))) return t;
    t += 1;
    s.advanceTo(t);
  }
  throw new Error('condition never met');
}

/** Signed offset of the shooter from sector `i`'s centre for a ring angle. */
function offsetFrom(i: number, angle: number): number {
  const local = (((-angle % 360) + 360) % 360);
  let d = local - (i * 90 + 45);
  d = ((d + 540) % 360) - 180;
  return d;
}

describe('initial state', () => {
  it('starts in READY with spec values', () => {
    expect(new GameSession().snapshot()).toEqual({
      phase: 'ready',
      score: 0,
      lives: 3,
      combo: 0,
      bestCombo: 0,
      speedDegPerSec: 80,
      ringAngleDeg: 235,
      targetIndex: 0,
      attempts: 0,
    });
  });

  it('does not rotate the ring while READY', () => {
    const s = new GameSession();
    s.advanceTo(0);
    s.advanceTo(5000);
    expect(s.snapshot().ringAngleDeg).toBe(235);
  });

  it('default start: first target (mint) is centred under the shooter after 1 s', () => {
    const s = new GameSession(C, seqRng(0));
    s.start(0);
    runTo(s, 0, 1000);
    const r = ok(s.shoot(1000));
    expect(r.ringAngleDeg).toBeCloseTo(315);
    expect(r).toMatchObject({ outcome: 'perfect', targetIndex: 0 });
  });

  it('the start input is not a shot and arms the input lock', () => {
    const s = new GameSession(C, seqRng(0));
    expect(s.start(100)).toBe(true);
    expect(s.start(100)).toBe(false);
    expect(s.snapshot().attempts).toBe(0);
    expect(s.shoot(100 + LOCK - 1)).toEqual({ accepted: false, reason: 'locked' });
    expect(s.shoot(100 + LOCK).accepted).toBe(true);
  });

  it('rejects shots in READY', () => {
    expect(new GameSession().shoot(0)).toEqual({ accepted: false, reason: 'not-playing' });
  });
});

describe('scoring, combo and speed', () => {
  it('HIT: +10, combo +1, speed +5', () => {
    const s = playingAt(angleFor(0, 25));
    expect(ok(s.shoot(LOCK))).toMatchObject({
      outcome: 'hit', points: 10, score: 10, combo: 1, lives: 3, speedDegPerSec: 85,
    });
  });

  it('PERFECT: +20, combo +1, speed +5', () => {
    const s = playingAt(angleFor(2, -7), seqRng(0), { firstTargetIndex: 2 });
    expect(ok(s.shoot(LOCK))).toMatchObject({
      outcome: 'perfect', points: 20, score: 20, combo: 1, speedDegPerSec: 85,
    });
  });

  it('accumulates score/combo/speed over consecutive hits (mixed hit & perfect)', () => {
    const s = new GameSession(C, seqRng(0)); // target always mint
    s.start(0);
    let t = 0;
    const res: ShotResult[] = [];
    // perfect, hit, perfect
    for (const window of [5, 25, 5]) {
      t = waitUntil(s, t + LOCK, (a) => {
        const d = offsetFrom(0, a);
        return window === 5 ? Math.abs(d) <= 5 : d >= 20 && d <= 30;
      });
      res.push(ok(s.shoot(t)));
    }
    expect(res.map((r) => r.outcome)).toEqual(['perfect', 'hit', 'perfect']);
    expect(res.map((r) => r.score)).toEqual([20, 30, 50]);
    expect(res.map((r) => r.combo)).toEqual([1, 2, 3]);
    expect(res.map((r) => r.speedDegPerSec)).toEqual([85, 90, 95]);
    expect(s.snapshot().bestCombo).toBe(3);
  });

  it('caps speed at 240°/s', () => {
    const s = playingAt(angleFor(0, 0), seqRng(0), { startSpeedDegPerSec: 235 });
    expect(ok(s.shoot(LOCK)).speedDegPerSec).toBe(240);
    const t = waitUntil(s, 2 * LOCK, (a) => Math.abs(offsetFrom(0, a)) <= 5);
    const r = ok(s.shoot(t));
    expect(r.outcome).toBe('perfect');
    expect(r.speedDegPerSec).toBe(240);
  });

  it('reaches the cap after 32 successful shots from 80°/s', () => {
    const s = new GameSession(C, seqRng(0));
    s.start(0);
    let t = 0;
    const speeds: number[] = [];
    for (let i = 0; i < 34; i++) {
      t = waitUntil(s, t + LOCK, (a) => Math.abs(offsetFrom(0, a)) <= 5);
      speeds.push(ok(s.shoot(t)).speedDegPerSec);
    }
    expect(speeds[30]).toBe(235);
    expect(speeds[31]).toBe(240);
    expect(speeds[33]).toBe(240);
  });
});

describe('misses, lives and game over', () => {
  it('wrong colour: −1 life, combo reset, speed and score kept', () => {
    // First shot perfect on mint; RNG 0.3 → next target pink.
    const s = playingAt(angleFor(0, 0), seqRng(0.3));
    expect(ok(s.shoot(LOCK))).toMatchObject({ outcome: 'perfect', combo: 1, nextTargetIndex: 1 });
    // Shortly after, mint is still under the shooter but the target is pink.
    runTo(s, LOCK, 2 * LOCK);
    expect(ok(s.shoot(2 * LOCK))).toMatchObject({
      outcome: 'miss',
      missReason: 'wrong-color',
      points: 0,
      score: 20,
      combo: 0,
      lives: 2,
      speedDegPerSec: 85,
    });
  });

  it('gap: counts as a miss', () => {
    const s = playingAt(angleFor(0, 44));
    expect(ok(s.shoot(LOCK))).toMatchObject({ outcome: 'miss', missReason: 'gap', lives: 2, combo: 0 });
  });

  it('GAME OVER at zero lives; then rejects input and stops the ring', () => {
    const s = playingAt(angleFor(0, 44), seqRng(0), { startLives: 2 });
    const r1 = ok(s.shoot(LOCK));
    expect(r1).toMatchObject({ outcome: 'miss', lives: 1, gameOver: false });
    const t = waitUntil(s, 2 * LOCK, (a) => Math.abs(offsetFrom(0, a)) > 42);
    const r2 = ok(s.shoot(t));
    expect(r2).toMatchObject({ outcome: 'miss', lives: 0, gameOver: true });
    expect(r2.nextTargetIndex).toBe(r2.targetIndex); // no re-roll after the end
    expect(s.snapshot().phase).toBe('gameover');

    expect(s.shoot(t + LOCK)).toEqual({ accepted: false, reason: 'not-playing' });
    expect(s.shoot(t + 60_000)).toEqual({ accepted: false, reason: 'not-playing' });
    const frozen = s.snapshot().ringAngleDeg;
    runTo(s, t, t + 2000);
    expect(s.snapshot()).toMatchObject({ ringAngleDeg: frozen, lives: 0, attempts: 2 });
  });

  it('default game ends after exactly three misses', () => {
    const s = playingAt(angleFor(0, 44), seqRng(0.3)); // target pink, mint/gap under shooter
    let t = LOCK;
    const lives: number[] = [];
    for (let i = 0; i < 3; i++) {
      const r = ok(s.shoot(t));
      lives.push(r.lives);
      t = waitUntil(s, t + LOCK, (a) => offsetFrom(1, a) < -45 || offsetFrom(1, a) > 45);
    }
    expect(lives).toEqual([2, 1, 0]);
    expect(s.currentPhase).toBe('gameover');
  });

  it('waiting without tapping never removes lives', () => {
    const s = new GameSession(C, seqRng(0));
    s.start(0);
    runTo(s, 0, 60_000);
    expect(s.snapshot()).toMatchObject({ lives: 3, phase: 'playing', attempts: 0 });
  });
});

describe('input lock (180 ms)', () => {
  it('ignores inputs inside the lock window; exactly one outcome per accepted input', () => {
    const s = new GameSession(C, seqRng(0));
    s.start(0);
    runTo(s, 0, 1000);
    expect(s.shoot(1000).accepted).toBe(true);
    expect(s.shoot(1000)).toEqual({ accepted: false, reason: 'locked' });
    expect(s.shoot(1000 + LOCK - 0.5)).toEqual({ accepted: false, reason: 'locked' });
    expect(s.snapshot().attempts).toBe(1);
    expect(s.shoot(1000 + LOCK).accepted).toBe(true);
    expect(s.snapshot().attempts).toBe(2);
  });

  it('a rejected input changes nothing', () => {
    const s = new GameSession(C, seqRng(0));
    s.start(0);
    runTo(s, 0, 1000);
    s.shoot(1000);
    const before = s.snapshot();
    s.shoot(1050);
    expect(s.snapshot()).toEqual(before);
  });
});

describe('time handling', () => {
  it('evaluates the ring angle at the input timestamp, between frames', () => {
    const s = new GameSession(C, seqRng(0));
    s.start(0);
    runTo(s, 0, 496); // last frame at 496 ms
    const r = ok(s.shoot(530)); // input 34 ms after that frame
    expect(r.ringAngleDeg).toBeCloseTo(235 + 80 * 0.53);
  });

  it('rewinds to input timestamps slightly older than the last frame', () => {
    const s = new GameSession(C, seqRng(0));
    s.start(0);
    runTo(s, 0, 500);
    expect(ok(s.shoot(480)).ringAngleDeg).toBeCloseTo(235 + 80 * 0.48);
    // The ring itself never moves backwards.
    expect(s.snapshot().ringAngleDeg).toBeCloseTo(235 + 80 * 0.5);
  });

  it('clamps a huge frame gap (backgrounding) to maxStepMs', () => {
    const s = new GameSession(C, seqRng(0));
    s.start(0);
    s.advanceTo(10);
    const before = s.snapshot().ringAngleDeg;
    s.advanceTo(60_000);
    expect(s.snapshot().ringAngleDeg - before).toBeCloseTo((80 * C.maxStepMs) / 1000);
  });

  it('resync re-anchors the clock without moving the ring', () => {
    const s = new GameSession(C, seqRng(0));
    s.start(0);
    const before = s.snapshot().ringAngleDeg;
    s.resync(5_000);
    expect(s.snapshot().ringAngleDeg).toBe(before);
    s.advanceTo(5_050);
    expect(s.snapshot().ringAngleDeg).toBeCloseTo(before + 4);
  });
});

describe('target selection', () => {
  it.each([
    [0, 0], [0.249, 0], [0.25, 1], [0.5, 2], [0.74, 2], [0.75, 3], [0.9999, 3],
  ] as const)('rng %s → colour %s', (r, expected) => {
    const s = new GameSession(C, () => r);
    s.start(0);
    runTo(s, 0, LOCK);
    expect(ok(s.shoot(LOCK)).nextTargetIndex).toBe(expected);
  });

  it('allows repeated targets', () => {
    const s = new GameSession(resolveConfig({ startLives: 10 }), seqRng(0.6, 0.6, 0.6));
    s.start(0);
    const next: number[] = [];
    let t = LOCK;
    for (let i = 0; i < 3; i++) {
      runTo(s, t - LOCK, t);
      next.push(ok(s.shoot(t)).nextTargetIndex);
      t += LOCK;
    }
    expect(next).toEqual([2, 2, 2]);
  });

  it('is robust to a misbehaving RNG', () => {
    for (const r of [1, -0.5, Number.NaN]) {
      const s = new GameSession(C, () => r);
      s.start(0);
      runTo(s, 0, LOCK);
      const n = ok(s.shoot(LOCK)).nextTargetIndex;
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(4);
    }
  });
});

describe('restart', () => {
  it('resets score, lives, combo, speed, angle, target and timers', () => {
    const s = playingAt(angleFor(0, 0), seqRng(0.6), { startLives: 1 });
    ok(s.shoot(LOCK)); // perfect → score 20, speed 85, next target yellow
    runTo(s, LOCK, 2 * LOCK);
    expect(ok(s.shoot(2 * LOCK)).gameOver).toBe(true); // mint under shooter, target yellow

    s.restart(10_000);
    expect(s.snapshot()).toEqual({
      phase: 'playing',
      score: 0,
      lives: 1,
      combo: 0,
      bestCombo: 0,
      speedDegPerSec: 80,
      ringAngleDeg: s.config.initialRingAngleDeg,
      targetIndex: 0,
      attempts: 0,
    });
    // The restart input is not a shot and arms the lock.
    expect(s.shoot(10_000)).toEqual({ accepted: false, reason: 'locked' });
    // The clock restarts from the restart time (no jump from the old clock).
    s.advanceTo(10_016);
    expect(s.snapshot().ringAngleDeg).toBeCloseTo(s.config.initialRingAngleDeg + 80 * 0.016);
  });

  it('reset() returns to READY with fresh state', () => {
    const s = new GameSession();
    s.start(0);
    s.reset();
    expect(s.snapshot()).toMatchObject({ phase: 'ready', score: 0, lives: 3 });
  });
});
