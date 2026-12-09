import Phaser from 'phaser';
import type { Layout } from '../core/layout';
import { BACKGROUND, HEART_RED, MISS_RED, PERFECT_WHITE, SECTOR_COLORS, toCssHex } from '../core/palette';
import { buildSectors, toScreenRadians, type RingConfig } from '../core/ring';
import { localAngleUnderShooter } from '../core/shot';
import type { ShotResult } from '../core/session';
import { GOLD, type FeedbackConfig, type ParticleBurst } from '../feedback/config';
import { heartPoints } from '../feedback/heart';
import { allocateParticles, attackRecovery } from '../feedback/math';

const SPARK = 'fx-spark';
const CONFETTI = 'fx-confetti';
const VIGNETTE = 'fx-vignette';
/** Diameter of the spark texture in texture pixels. */
const SPARK_D = 24;
const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';

/** Draws a filled heart `width` wide centred on the graphics origin. */
export function drawHeart(
  g: Phaser.GameObjects.Graphics,
  width: number,
  color: number,
  alpha = 1,
  stroke?: { readonly color: number; readonly width: number },
): void {
  const pts = heartPoints(width);
  g.fillStyle(color, alpha).fillPoints(pts, true, true);
  if (stroke) g.lineStyle(stroke.width, stroke.color, 1).strokePoints(pts, true, true);
}

interface FloatLine {
  readonly text: string;
  readonly color: string;
  /** Relative to layout.feedbackSize. */
  readonly size: number;
  readonly stroke?: string;
}

export interface FxStats {
  readonly particlesAlive: number;
  readonly heartParticles: number;
  readonly floatingActive: number;
  readonly fxObjects: number;
  readonly ringFxObjects: number;
  /** Largest current sector-pulse scale (1 = idle). */
  readonly pulseScale: number;
}

/**
 * All transient visual feedback. Rendering only: it receives already
 * evaluated ShotResults and never influences gameplay.
 *
 * Reuse: 4 particle emitters, 4 sector-pulse overlays, one vignette and a
 * floating-text pool are created once and recycled. Short-lived objects
 * (impact markers, waves, life ghosts) are owned by two containers that
 * `clear()` empties, together with every tween/timer this class started.
 */
export class FeedbackFx {
  private L!: Layout;
  private dpr = 1;

  private readonly fxLayer: Phaser.GameObjects.Container;
  /** Rotates with the ring: impact markers and sector pulses live here. */
  readonly ringFx: Phaser.GameObjects.Container;
  private readonly pulses: Phaser.GameObjects.Graphics[] = [];
  private readonly vignette: Phaser.GameObjects.Image;

  private readonly hitEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly perfectEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly accentEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly confettiEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly heartEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly emitters: Phaser.GameObjects.Particles.ParticleEmitter[];

  private readonly textPool: Phaser.GameObjects.Text[] = [];
  private readonly activeTexts = new Set<Phaser.GameObjects.Text>();
  /**
   * Full config per emitter. Phaser's updateConfig() only overrides keys that
   * already existed at creation (MergeRight), so we always call setConfig()
   * with a complete object built here.
   */
  private readonly emitterConfig = new Map<
    Phaser.GameObjects.Particles.ParticleEmitter,
    Phaser.Types.GameObjects.Particles.ParticleEmitterConfig
  >();
  /** One running tween per key (prevents stacking on repeated triggers). */
  private readonly solo = new Map<string, Phaser.Tweens.Tween>();

  constructor(
    private readonly scene: Phaser.Scene,
    private cfg: FeedbackConfig,
    private readonly ring: RingConfig,
  ) {
    this.makeTextures();
    this.ringFx = scene.add.container(0, 0).setDepth(2);
    for (let i = 0; i < ring.sectorCount; i++) {
      const g = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
      this.pulses.push(g);
      this.ringFx.add(g);
    }
    this.fxLayer = scene.add.container(0, 0).setDepth(5);

    const base = { emitting: false, blendMode: Phaser.BlendModes.ADD, alpha: { start: 1, end: 0 } };
    const make = (texture: string, config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig, depth: number) => {
      const e = scene.add.particles(0, 0, texture, config).setDepth(depth);
      this.emitterConfig.set(e, config);
      return e;
    };
    this.hitEmitter = make(SPARK, base, 6);
    this.perfectEmitter = make(SPARK, base, 6);
    this.accentEmitter = make(SPARK, { ...base, tint: [PERFECT_WHITE, GOLD, GOLD] }, 6);
    this.confettiEmitter = make(
      CONFETTI,
      {
        emitting: false,
        tint: [...SECTOR_COLORS, GOLD],
        rotate: { min: 0, max: 360 },
        alpha: { start: 1, end: 0, ease: 'Quad.easeIn' },
      },
      12,
    );
    // Heart shards: above the Game Over dim so the final heart is seen breaking.
    this.heartEmitter = make(SPARK, { ...base, tint: [HEART_RED, HEART_RED, MISS_RED, 0xff7a8a] }, 11);
    this.emitters = [
      this.hitEmitter,
      this.perfectEmitter,
      this.accentEmitter,
      this.confettiEmitter,
      this.heartEmitter,
    ];

    this.vignette = scene.add.image(0, 0, VIGNETTE).setOrigin(0).setAlpha(0).setDepth(8);
  }

  /** Swap the effective config (e.g. reduced-motion preference changed). */
  setConfig(cfg: FeedbackConfig): void {
    this.cfg = cfg;
    if (this.L) this.layout(this.L, this.dpr);
  }

  layout(L: Layout, dpr: number): void {
    this.L = L;
    this.dpr = dpr;
    this.ringFx.setPosition(L.centerX, L.ringY);
    this.vignette.setDisplaySize(L.width, L.height);
    this.drawPulses();
    const burst = (b: ParticleBurst) => ({
      speed: { min: b.speedPx[0] * dpr, max: b.speedPx[1] * dpr },
      lifespan: { min: b.lifeMs[0], max: b.lifeMs[1] },
      scale: { min: (b.sizePx[0] * dpr) / SPARK_D, max: (b.sizePx[1] * dpr) / SPARK_D },
      maxAliveParticles: this.cfg.particles.maxActive,
    });
    this.configure(this.hitEmitter, burst(this.cfg.hit.particles));
    this.configure(this.perfectEmitter, burst(this.cfg.perfect.particles));
    this.configure(this.accentEmitter, burst(this.cfg.perfect.particles));
    this.configure(this.heartEmitter, { ...burst(this.cfg.lifeLoss.particles), gravityY: 240 * dpr });
    const c = this.cfg.gameOver.confetti;
    this.configure(this.confettiEmitter, {
      ...burst(c),
      scale: { min: (c.sizePx[0] * dpr) / 8, max: (c.sizePx[1] * dpr) / 8 },
      gravityY: 520 * dpr,
    });
  }

  setRotation(rad: number): void {
    this.ringFx.setRotation(rad);
  }

  // ───────────────────────────── shot feedback ─────────────────────────────

  /**
   * Feedback for an evaluated shot. `ringAngleNowDeg` is the current ring
   * angle, used to place effects where the captured spot is right now.
   */
  shot(r: ShotResult, ringAngleNowDeg: number): void {
    this.addImpactMarker(r);
    const color = SECTOR_COLORS[r.targetIndex]!;
    const local = localAngleUnderShooter(r.ringAngleDeg);
    const theta = toScreenRadians(local + ringAngleNowDeg);
    const x = this.L.centerX + Math.cos(theta) * this.L.ringRadius;
    const y = this.L.ringY + Math.sin(theta) * this.L.ringRadius;

    if (r.outcome === 'miss') {
      this.missFeedback(r);
      return;
    }
    const perfect = r.outcome === 'perfect';
    if (r.sectorIndex !== null) this.pulseSector(r.sectorIndex, perfect);

    if (perfect) {
      const p = this.cfg.perfect;
      const accents = Math.round(p.particles.count * p.accentShare);
      this.burst(this.perfectEmitter, p.particles.count - accents, x, y, color);
      this.burst(this.accentEmitter, accents, x, y);
      if (p.wave.enabled) this.wave(color);
      this.float(
        [{ text: `PERFECT +${r.points}`, color: toCssHex(PERFECT_WHITE), size: 1.2, stroke: toCssHex(GOLD) }],
        this.L.feedbackY,
      );
    } else {
      this.burst(this.hitEmitter, this.cfg.hit.particles.count, x, y, color);
      this.float([{ text: `+${r.points}`, color: toCssHex(color), size: 1 }], this.L.feedbackY);
    }
  }

  private missFeedback(r: ShotResult): void {
    const m = this.cfg.miss;
    // Peripheral vignette. Restarting from the CURRENT alpha (not 0) means
    // rapid misses extend the flash instead of strobing.
    this.soloTween('vignette', {
      targets: this.vignette,
      alpha: m.vignetteAlpha,
      duration: m.vignetteAttackMs,
      ease: 'Quad.easeOut',
      onComplete: () =>
        this.soloTween('vignette', {
          targets: this.vignette,
          alpha: 0,
          duration: m.vignetteFadeMs,
          ease: 'Quad.easeIn',
        }),
    });
    const cam = this.scene.cameras.main;
    if (m.shakePx > 0) {
      const amp = m.shakePx * this.dpr;
      cam.shake(m.shakeMs, new Phaser.Math.Vector2(amp / cam.width, amp / cam.height), true);
    }
    const reason = r.missReason === 'gap' ? 'GAP' : 'WRONG COLOR';
    this.float(
      [
        { text: 'MISS', color: toCssHex(MISS_RED), size: 1.05 },
        { text: `−1 LIFE · ${reason}`, color: '#ffd0d0', size: 0.5 },
      ],
      this.L.feedbackY,
    );
  }

  /**
   * Lost heart: a copy of the HUD heart swells to `swellScale` (swellMs),
   * flashes, and at `breakAtMs` is replaced by a burst of red shards that
   * fade out by `totalMs`. The HUD slot underneath already shows the dark
   * "lost" silhouette, so the remaining hearts never move.
   */
  loseLife(x: number, y: number, width: number): void {
    const l = this.cfg.lifeLoss;
    const ghost = this.scene.add.graphics({ x, y });
    drawHeart(ghost, width * 1.35, HEART_RED, l.glowAlpha);
    drawHeart(ghost, width, HEART_RED, 1);
    const flash = this.scene.add.graphics({ x, y }).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    drawHeart(flash, width, 0xffffff, 0.85);
    this.fxLayer.add([ghost, flash]);
    this.scene.tweens.add({
      targets: [ghost, flash],
      scale: l.swellScale,
      duration: l.swellMs,
      ease: 'Quad.easeOut',
    });
    this.scene.tweens.add({ targets: flash, alpha: 1, duration: l.swellMs, ease: 'Quad.easeIn' });
    this.scene.time.delayedCall(l.breakAtMs, () => {
      ghost.destroy();
      flash.destroy();
      this.burst(this.heartEmitter, l.particles.count, x, y);
    });
  }

  /** Confetti around the final score, aimed away from the text. */
  confetti(cx: number, cy: number, spread: number): void {
    const n = this.cfg.gameOver.confetti.count;
    const half = Math.round(n / 2);
    this.configure(this.confettiEmitter, { angle: { min: 195, max: 265 } });
    this.burst(this.confettiEmitter, half, cx - spread, cy);
    this.configure(this.confettiEmitter, { angle: { min: 275, max: 345 } });
    this.burst(this.confettiEmitter, n - half, cx + spread, cy);
  }

  // ───────────────────────────── building blocks ─────────────────────────────

  /** Merges `patch` into the emitter's full config and applies it (see emitterConfig). */
  private configure(
    emitter: Phaser.GameObjects.Particles.ParticleEmitter,
    patch: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig,
  ): void {
    const next = { ...this.emitterConfig.get(emitter), ...patch };
    this.emitterConfig.set(emitter, next);
    emitter.setConfig(next);
  }

  private burst(
    emitter: Phaser.GameObjects.Particles.ParticleEmitter,
    requested: number,
    x: number,
    y: number,
    tint?: number,
  ): void {
    const n = allocateParticles(requested, this.particlesAlive(), this.cfg.particles.maxActive);
    if (n <= 0) return;
    if (tint !== undefined) emitter.particleTint = tint;
    emitter.explode(n, x, y);
  }

  particlesAlive(): number {
    return this.emitters.reduce((sum, e) => sum + e.getAliveParticleCount(), 0);
  }

  private addImpactMarker(r: ShotResult): void {
    const L = this.L;
    const theta = toScreenRadians(localAngleUnderShooter(r.ringAngleDeg));
    const marker = this.scene.add.graphics({
      x: Math.cos(theta) * L.ringRadius,
      y: Math.sin(theta) * L.ringRadius,
    });
    marker.setRotation(theta + Math.PI / 2);
    const color = SECTOR_COLORS[r.targetIndex]!;
    if (r.outcome === 'miss') {
      const k = L.ringThickness * 0.75;
      marker.lineStyle(L.unit * 1.6, BACKGROUND, 0.9);
      marker.lineBetween(-k, -k, k, k).lineBetween(-k, k, k, -k);
      marker.lineStyle(L.unit * 0.9, MISS_RED, 1);
      marker.lineBetween(-k, -k, k, k).lineBetween(-k, k, k, -k);
    } else {
      const c = r.outcome === 'perfect' ? PERFECT_WHITE : color;
      marker.fillStyle(c, 1);
      marker.fillRoundedRect(-L.unit * 0.6, -L.ringThickness, L.unit * 1.2, L.ringThickness * 2, L.unit * 0.6);
    }
    this.ringFx.add(marker);
    this.scene.tweens.add({
      targets: marker,
      alpha: 0,
      delay: 260,
      duration: 380,
      ease: 'Quad.easeIn',
      onComplete: () => marker.destroy(),
    });
  }

  /** Radial pulse of one sector: scaled about the ring centre, so angles never change. */
  private pulseSector(index: number, perfect: boolean): void {
    const g = this.pulses[index];
    if (!g) return;
    const p = perfect ? this.cfg.perfect.pulse : this.cfg.hit.pulse;
    const total = p.attackMs + p.recoveryMs;
    g.setVisible(true).setScale(1).setAlpha(0);
    this.soloTween(`pulse${index}`, {
      targets: { t: 0 },
      t: total,
      duration: total,
      onUpdate: (tw: Phaser.Tweens.Tween) => {
        const e = attackRecovery(tw.getValue() ?? 0, p.attackMs, p.recoveryMs);
        g.setScale(1 + (p.scale - 1) * e).setAlpha(e);
      },
      onComplete: () => g.setVisible(false),
    });
  }

  private wave(color: number): void {
    const L = this.L;
    const w = this.cfg.perfect.wave;
    const g = this.scene.add.graphics({ x: L.centerX, y: L.ringY }).setBlendMode(Phaser.BlendModes.ADD);
    g.lineStyle(L.ringThickness * 0.5, GOLD, 0.7).strokeCircle(0, 0, L.ringRadius * 1.04);
    g.lineStyle(L.ringThickness * 0.22, PERFECT_WHITE, 1).strokeCircle(0, 0, L.ringRadius);
    g.lineStyle(L.ringThickness * 0.9, color, 0.25).strokeCircle(0, 0, L.ringRadius * 0.96);
    this.fxLayer.add(g);
    this.scene.tweens.add({
      targets: g,
      scale: w.scale,
      alpha: 0,
      duration: w.durationMs,
      ease: 'Cubic.easeOut',
      onComplete: () => g.destroy(),
    });
  }

  /**
   * Pooled floating text: pops in with overshoot, shoots up fast, slows and
   * fades. Older texts still visible are hurried out so feedback never piles up.
   */
  private float(lines: readonly FloatLine[], y: number): void {
    const f = this.cfg.floatingText;
    const L = this.L;
    for (const t of this.activeTexts) {
      this.scene.tweens.killTweensOf(t);
      this.scene.tweens.add({
        targets: t,
        alpha: 0,
        duration: f.hurryOutMs,
        onComplete: () => this.release(t),
      });
    }
    this.activeTexts.clear();

    const rise = Math.min(f.risePx * this.dpr, y - L.feedbackSize * 0.6 - L.feedbackTopY);
    let lineY = y;
    for (const line of lines) {
      const size = Math.round(L.feedbackSize * line.size);
      const t = this.acquire()
        .setText(line.text)
        .setColor(line.color)
        .setFontSize(size)
        .setStroke(line.stroke ?? toCssHex(BACKGROUND), Math.max(2, size * 0.14))
        .setPosition(L.centerX, lineY)
        .setAlpha(1)
        .setScale(0.6)
        .setVisible(true);
      t.setShadow(0, 0, line.stroke ?? line.color, size * 0.35, false, true);
      this.activeTexts.add(t);
      this.scene.tweens.add({ targets: t, scale: 1, duration: f.popMs, ease: 'Back.easeOut', easeParams: [f.popScale * 2] });
      this.scene.tweens.add({ targets: t, y: lineY - Math.max(0, rise), duration: f.durationMs, ease: 'Cubic.easeOut' });
      this.scene.tweens.add({
        targets: t,
        alpha: 0,
        delay: f.durationMs * f.fadeStart,
        duration: f.durationMs * (1 - f.fadeStart),
        ease: 'Quad.easeIn',
        onComplete: () => {
          this.activeTexts.delete(t);
          this.release(t);
        },
      });
      lineY += size * 0.95;
    }
  }

  private acquire(): Phaser.GameObjects.Text {
    const t =
      this.textPool.pop() ??
      this.scene.add
        .text(0, 0, '', { fontFamily: FONT_FAMILY, fontStyle: '900' })
        .setOrigin(0.5)
        .setDepth(7);
    return t;
  }

  private release(t: Phaser.GameObjects.Text): void {
    this.scene.tweens.killTweensOf(t);
    t.setVisible(false);
    if (!this.textPool.includes(t)) this.textPool.push(t);
  }

  private soloTween(key: string, config: Phaser.Types.Tweens.TweenBuilderConfig): void {
    this.solo.get(key)?.remove();
    const tw = this.scene.tweens.add({
      ...config,
      onComplete: (...args: unknown[]) => {
        if (this.solo.get(key) === tw) this.solo.delete(key);
        (config.onComplete as ((...a: unknown[]) => void) | undefined)?.(...args);
      },
    });
    this.solo.set(key, tw);
  }

  // ───────────────────────────── lifecycle ─────────────────────────────

  /** Removes every transient effect. Call on restart (tweens are killed by the scene). */
  clear(): void {
    for (const tw of this.solo.values()) tw.remove();
    this.solo.clear();
    for (const e of this.emitters) e.killAll();
    this.fxLayer.removeAll(true);
    for (const child of [...this.ringFx.list]) {
      if (!this.pulses.includes(child as Phaser.GameObjects.Graphics)) child.destroy();
    }
    for (const g of this.pulses) g.setVisible(false).setScale(1).setAlpha(0);
    for (const t of [...this.activeTexts]) this.release(t);
    this.activeTexts.clear();
    this.vignette.setAlpha(0);
    this.scene.cameras.main.resetFX();
  }

  stats(): FxStats {
    return {
      particlesAlive: this.particlesAlive(),
      heartParticles: this.heartEmitter.getAliveParticleCount(),
      floatingActive: this.activeTexts.size,
      fxObjects: this.fxLayer.length,
      ringFxObjects: this.ringFx.length - this.pulses.length,
      pulseScale: Math.max(1, ...this.pulses.filter((g) => g.visible).map((g) => g.scaleX)),
    };
  }

  // ───────────────────────────── drawing ─────────────────────────────

  private drawPulses(): void {
    const { ringRadius: r, ringThickness: t } = this.L;
    const sectors = buildSectors(this.ring);
    this.pulses.forEach((g, i) => {
      const s = sectors[i]!;
      const color = SECTOR_COLORS[i % SECTOR_COLORS.length]!;
      const a0 = toScreenRadians(s.start);
      const a1 = toScreenRadians(s.end);
      const band = (inner: number, outer: number, c: number, alpha: number) => {
        g.fillStyle(c, alpha);
        g.beginPath();
        g.arc(0, 0, outer, a0, a1, false);
        g.arc(0, 0, inner, a1, a0, true);
        g.closePath();
        g.fillPath();
      };
      g.clear();
      band(r - t * 1.4, r + t * 1.4, color, 0.25);
      band(r - t * 0.6, r + t * 0.6, color, 0.7);
      band(r - t * 0.2, r + t * 0.2, 0xffffff, 0.55);
    });
  }

  private makeTextures(): void {
    const tex = this.scene.textures;
    if (!tex.exists(SPARK)) {
      const g = this.scene.make.graphics({}, false);
      const R = SPARK_D / 2;
      g.fillStyle(0xffffff, 0.22).fillCircle(R, R, R);
      g.fillStyle(0xffffff, 0.6).fillCircle(R, R, R * 0.62);
      g.fillStyle(0xffffff, 1).fillCircle(R, R, R * 0.36);
      g.generateTexture(SPARK, SPARK_D, SPARK_D);
      g.destroy();
    }
    if (!tex.exists(CONFETTI)) {
      const g = this.scene.make.graphics({}, false);
      g.fillStyle(0xffffff, 1).fillRoundedRect(0, 0, 8, 14, 2);
      g.generateTexture(CONFETTI, 8, 14);
      g.destroy();
    }
    if (!tex.exists(VIGNETTE)) {
      // Radial gradient: transparent centre, red periphery (keeps centre readable).
      const size = 256;
      const canvas = tex.createCanvas(VIGNETTE, size, size);
      const ctx = canvas?.getContext();
      if (canvas && ctx) {
        const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.22, size / 2, size / 2, size * 0.72);
        grad.addColorStop(0, 'rgba(255,45,45,0)');
        grad.addColorStop(0.55, 'rgba(255,45,45,0.18)');
        grad.addColorStop(1, 'rgba(255,45,45,0.85)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        canvas.refresh();
      }
    }
  }
}
