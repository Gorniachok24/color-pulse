/**
 * Feedback (VFX + audio) configuration — presentation only.
 *
 * Nothing here influences gameplay: hit detection, scoring, lives and speed
 * live in src/core and are untouched by these values. Pure data + pure
 * functions, no Phaser / DOM, so it is unit-tested.
 *
 * Units: "px" values are LOGICAL (CSS) pixels; the renderer multiplies them by
 * the device pixel ratio. Times are milliseconds.
 */

export type Range = readonly [min: number, max: number];

export interface ParticleBurst {
  readonly count: number;
  readonly sizePx: Range;
  readonly speedPx: Range;
  readonly lifeMs: Range;
}

export interface SectorPulse {
  /** Peak radial scale of the hit sector overlay (angles are unchanged). */
  readonly scale: number;
  readonly attackMs: number;
  readonly recoveryMs: number;
}

export interface Tone {
  /** Start offset from the trigger, seconds. */
  readonly at: number;
  readonly freq: number;
  /** Optional end frequency for a glide. */
  readonly freqEnd?: number;
  readonly duration: number;
  readonly type: OscillatorType;
  readonly gain: number;
}

export type SoundKind = 'hit' | 'perfect' | 'miss' | 'gameOver';

export interface FeedbackConfig {
  readonly idle: {
    readonly scaleMax: number;
    readonly cycleMs: number;
    readonly glowAlpha: Range;
  };
  readonly tap: {
    readonly squashScale: number;
    readonly squashMs: number;
    readonly recoverMs: number;
  };
  readonly projectileMs: number;
  readonly hit: { readonly pulse: SectorPulse; readonly particles: ParticleBurst };
  readonly perfect: {
    readonly pulse: SectorPulse;
    readonly particles: ParticleBurst;
    /** Share of PERFECT particles drawn as white/gold accents. */
    readonly accentShare: number;
    readonly wave: { readonly enabled: boolean; readonly scale: number; readonly durationMs: number };
  };
  readonly miss: {
    readonly vignetteAlpha: number;
    readonly vignetteAttackMs: number;
    readonly vignetteFadeMs: number;
    readonly shakeMs: number;
    readonly shakePx: number;
  };
  /** Lost heart: swells, bursts into particles, fades (all measured from the miss). */
  readonly lifeLoss: {
    readonly swellScale: number;
    readonly swellMs: number;
    /** Moment the heart is replaced by particles. */
    readonly breakAtMs: number;
    /** Every heart particle is gone by this time. */
    readonly totalMs: number;
    /** Alpha of the soft glow drawn around the breaking heart. */
    readonly glowAlpha: number;
    readonly particles: ParticleBurst;
  };
  readonly floatingText: {
    readonly durationMs: number;
    readonly popMs: number;
    readonly popScale: number;
    /** Distance travelled upwards, logical px (fast start, then eases out). */
    readonly risePx: number;
    /** Fraction of the duration before fading starts. */
    readonly fadeStart: number;
    /** Older texts still on screen are hurried out in this many ms. */
    readonly hurryOutMs: number;
  };
  readonly gameOver: {
    /** Pause between the final miss and the overlay. */
    readonly delayMs: number;
    readonly dimAtMs: number;
    readonly dimMs: number;
    readonly titleAtMs: number;
    readonly scoreAtMs: number;
    readonly countUpMs: number;
    readonly comboAtMs: number;
    readonly buttonAtMs: number;
    readonly elementInMs: number;
    /** Everything has finished animating by this time. */
    readonly endMs: number;
    /** Extra guard after the button appears before a tap can restart. */
    readonly restartGuardMs: number;
    readonly confetti: ParticleBurst;
  };
  readonly particles: { readonly maxActive: number };
  readonly audio: {
    readonly masterGain: number;
    readonly sessionType: string | null;
    readonly rebuildAfterFailedResumes: number;
    readonly sounds: Readonly<Record<SoundKind, readonly Tone[]>>;
  };
}

export const GOLD = 0xffd36b;

export const FEEDBACK: FeedbackConfig = {
  idle: { scaleMax: 1.07, cycleMs: 1400, glowAlpha: [0.55, 1] },
  tap: { squashScale: 0.9, squashMs: 40, recoverMs: 80 },
  projectileMs: 60,
  hit: {
    pulse: { scale: 1.12, attackMs: 60, recoveryMs: 160 },
    particles: { count: 24, sizePx: [2, 6], speedPx: [100, 260], lifeMs: [350, 650] },
  },
  perfect: {
    pulse: { scale: 1.2, attackMs: 60, recoveryMs: 220 },
    particles: { count: 48, sizePx: [2, 8], speedPx: [150, 380], lifeMs: [450, 850] },
    accentShare: 0.4,
    wave: { enabled: true, scale: 1.55, durationMs: 420 },
  },
  miss: {
    vignetteAlpha: 0.9,
    vignetteAttackMs: 40,
    vignetteFadeMs: 260,
    shakeMs: 100,
    shakePx: 4,
  },
  lifeLoss: {
    swellScale: 2.4,
    swellMs: 80,
    breakAtMs: 140,
    totalMs: 850,
    glowAlpha: 0.45,
    // Spread ≈ speed × life: ~2× the CP-003A distance (was 70–200 px/s × 380–510 ms).
    particles: { count: 64, sizePx: [2, 5], speedPx: [100, 290], lifeMs: [520, 710] },
  },
  floatingText: {
    durationMs: 650,
    popMs: 110,
    popScale: 1.25,
    risePx: 26,
    fadeStart: 0.4,
    hurryOutMs: 90,
  },
  gameOver: {
    delayMs: 450,
    dimAtMs: 0,
    dimMs: 200,
    titleAtMs: 100,
    scoreAtMs: 250,
    countUpMs: 450,
    comboAtMs: 500,
    buttonAtMs: 700,
    elementInMs: 250,
    endMs: 1100,
    restartGuardMs: 150,
    confetti: { count: 36, sizePx: [3, 7], speedPx: [120, 300], lifeMs: [700, 1000] },
  },
  particles: { maxActive: 150 },
  audio: {
    masterGain: 0.4,
    /** navigator.audioSession.type on iOS 16.4+ ('playback' = not muted by the ringer switch). */
    sessionType: 'playback',
    rebuildAfterFailedResumes: 3,
    sounds: {
      hit: [{ at: 0, freq: 880, freqEnd: 1040, duration: 0.11, type: 'sine', gain: 0.8 }],
      perfect: [
        { at: 0, freq: 1047, duration: 0.1, type: 'triangle', gain: 0.7 },
        { at: 0.065, freq: 1319, duration: 0.1, type: 'triangle', gain: 0.7 },
        { at: 0.13, freq: 1568, duration: 0.22, type: 'triangle', gain: 0.8 },
      ],
      miss: [{ at: 0, freq: 196, freqEnd: 110, duration: 0.22, type: 'triangle', gain: 0.9 }],
      gameOver: [
        { at: 0, freq: 659, duration: 0.22, type: 'sine', gain: 0.6 },
        { at: 0.18, freq: 523, duration: 0.22, type: 'sine', gain: 0.6 },
        { at: 0.36, freq: 392, duration: 0.5, type: 'sine', gain: 0.6 },
      ],
    },
  },
};

/** Multipliers applied when the user prefers reduced motion. */
export const REDUCED_MOTION = {
  particleCount: 0.4,
  /** Fraction of the normal pulse amplitude (scale − 1). */
  pulseAmplitude: 0.35,
  idleAmplitude: 0.3,
  shake: 0.25,
  flash: 0.5,
} as const;

function scaleBurst(b: ParticleBurst, k: number): ParticleBurst {
  return { ...b, count: Math.max(1, Math.round(b.count * k)) };
}

function scalePulse(p: SectorPulse, k: number): SectorPulse {
  return { ...p, scale: 1 + (p.scale - 1) * k };
}

/**
 * Returns the effective feedback config. With reduced motion: fewer
 * particles, smaller pulses and breathing, weaker shake and flash, and no
 * expanding wave. Timings are unchanged so feedback stays readable.
 */
export function resolveFeedback(base: FeedbackConfig, opts: { reducedMotion: boolean }): FeedbackConfig {
  if (!opts.reducedMotion) return base;
  const r = REDUCED_MOTION;
  return {
    ...base,
    idle: { ...base.idle, scaleMax: 1 + (base.idle.scaleMax - 1) * r.idleAmplitude },
    hit: { pulse: scalePulse(base.hit.pulse, r.pulseAmplitude), particles: scaleBurst(base.hit.particles, r.particleCount) },
    perfect: {
      ...base.perfect,
      pulse: scalePulse(base.perfect.pulse, r.pulseAmplitude),
      particles: scaleBurst(base.perfect.particles, r.particleCount),
      wave: { ...base.perfect.wave, enabled: false },
    },
    miss: {
      ...base.miss,
      shakePx: base.miss.shakePx * r.shake,
      vignetteAlpha: base.miss.vignetteAlpha * r.flash,
    },
    lifeLoss: {
      ...base.lifeLoss,
      swellScale: 1 + (base.lifeLoss.swellScale - 1) * r.pulseAmplitude,
      particles: scaleBurst(base.lifeLoss.particles, r.particleCount),
    },
    gameOver: { ...base.gameOver, confetti: scaleBurst(base.gameOver.confetti, r.particleCount) },
  };
}

/** Throws if timings or budgets are inconsistent. */
export function validateFeedback(c: FeedbackConfig): void {
  const errs: string[] = [];
  const range = (name: string, [a, b]: Range) => {
    if (!(a > 0 && b >= a)) errs.push(`${name} range`);
  };
  for (const [name, b] of [
    ['hit', c.hit.particles],
    ['perfect', c.perfect.particles],
    ['confetti', c.gameOver.confetti],
    ['lifeLoss', c.lifeLoss.particles],
  ] as const) {
    range(`${name}.sizePx`, b.sizePx);
    range(`${name}.speedPx`, b.speedPx);
    range(`${name}.lifeMs`, b.lifeMs);
    if (b.count > c.particles.maxActive) errs.push(`${name}.count exceeds maxActive`);
  }
  const g = c.gameOver;
  const steps = [g.dimAtMs, g.titleAtMs, g.scoreAtMs, g.comboAtMs, g.buttonAtMs];
  if (steps.some((v, i) => i > 0 && v < steps[i - 1]!)) errs.push('gameOver steps out of order');
  const finish = gameOverFinishMs(c);
  if (finish > g.endMs) errs.push(`gameOver finishes at ${finish} ms > endMs`);
  const ll = c.lifeLoss;
  if (!(ll.swellMs > 0 && ll.swellMs <= ll.breakAtMs)) errs.push('lifeLoss.swellMs must end by breakAtMs');
  if (ll.breakAtMs + ll.particles.lifeMs[1] > ll.totalMs) errs.push('lifeLoss particles outlive totalMs');
  if (ll.swellScale < 1) errs.push('lifeLoss.swellScale');
  if (c.floatingText.fadeStart <= 0 || c.floatingText.fadeStart >= 1) errs.push('floatingText.fadeStart');
  if (errs.length) throw new Error(`Invalid FeedbackConfig: ${errs.join(', ')}`);
}

/** Last moment of the Game Over presentation (ms after it starts). */
export function gameOverFinishMs(c: FeedbackConfig): number {
  const g = c.gameOver;
  return Math.max(
    g.dimAtMs + g.dimMs,
    g.titleAtMs + g.elementInMs,
    g.scoreAtMs + Math.max(g.countUpMs, g.elementInMs),
    g.comboAtMs + g.elementInMs,
    g.buttonAtMs + g.elementInMs,
  );
}
