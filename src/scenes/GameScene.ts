import Phaser from 'phaser';
import { APP_VERSION } from '../core/version';
import { computeLayout, type Layout } from '../core/layout';
import {
  BACKGROUND,
  MISS_RED,
  PERFECT_WHITE,
  SECTOR_COLORS,
  TEXT_MUTED,
  TEXT_PRIMARY,
  toCssHex,
} from '../core/palette';
import { buildSectors, toScreenRadians } from '../core/ring';
import { localAngleUnderShooter } from '../core/shot';
import { GameSession, type Phase, type ShotResult } from '../core/session';

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';

/** Presentation-only timings (ms). Gameplay timings live in core/config. */
const FX = {
  projectileMs: 80,
  markerMs: 450,
  floatMs: 650,
  gameOverDelayMs: 450,
  gameOverFadeMs: 250,
  /** PLAY AGAIN ignores input until this long after the overlay appears. */
  restartGuardMs: 400,
  hintAttempts: 3,
} as const;

const SPARK_TEXTURE = 'spark';

/** Picks the most accurate timestamp for an input event (see docs/TECH.md). */
function inputTimeMs(pointer: Phaser.Input.Pointer, maxAgeMs: number): number {
  const now = performance.now();
  const ts = (pointer.event as Event | undefined)?.timeStamp;
  if (typeof ts === 'number' && Number.isFinite(ts) && ts <= now && now - ts <= maxAgeMs) return ts;
  return now;
}

/**
 * The only gameplay scene. It owns no rules: it forwards input timestamps to
 * GameSession and renders the session state and shot results.
 */
export class GameScene extends Phaser.Scene {
  private session!: GameSession;
  private L!: Layout;

  // World
  private bgFlash!: Phaser.GameObjects.Rectangle;
  private ring!: Phaser.GameObjects.Graphics;
  private lane!: Phaser.GameObjects.Graphics;
  private ballRoot!: Phaser.GameObjects.Container;
  private ball!: Phaser.GameObjects.Graphics;
  private fxLayer!: Phaser.GameObjects.Container;
  /** FX that rotate with the ring (impact markers stay on the spot that was hit). */
  private ringFx!: Phaser.GameObjects.Container;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;

  // READY
  private title!: Phaser.GameObjects.Text;
  private instruction!: Phaser.GameObjects.Text;
  private playButton!: Phaser.GameObjects.Container;

  // PLAYING HUD
  private scoreText!: Phaser.GameObjects.Text;
  private lives!: Phaser.GameObjects.Graphics[];
  private comboText!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;

  // GAME OVER
  private overlay!: Phaser.GameObjects.Container;
  private overlayBg!: Phaser.GameObjects.Rectangle;
  private overlayTitle!: Phaser.GameObjects.Text;
  private overlayScoreLabel!: Phaser.GameObjects.Text;
  private overlayScore!: Phaser.GameObjects.Text;
  private overlayDetail!: Phaser.GameObjects.Text;
  private againButton!: Phaser.GameObjects.Container;
  private restartAllowedAt = Number.POSITIVE_INFINITY;

  private version!: Phaser.GameObjects.Text;

  constructor() {
    super('Game');
  }

  create(): void {
    this.session = new GameSession();
    this.cameras.main.setBackgroundColor(BACKGROUND);
    this.makeSparkTexture();

    this.bgFlash = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0).setOrigin(0);
    this.ring = this.add.graphics();
    this.ringFx = this.add.container(0, 0);
    this.lane = this.add.graphics();
    this.ball = this.add.graphics();
    this.ballRoot = this.add.container(0, 0, [this.ball]);
    this.fxLayer = this.add.container(0, 0);
    this.sparks = this.add.particles(0, 0, SPARK_TEXTURE, {
      emitting: false,
      lifespan: { min: 300, max: 600 },
      speed: { min: 150, max: 500 },
      scale: { start: 1, end: 0 },
      alpha: { start: 1, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
    });

    const text = (style: Phaser.Types.GameObjects.Text.TextStyle) =>
      this.add.text(0, 0, '', { fontFamily: FONT_FAMILY, color: TEXT_PRIMARY, ...style }).setOrigin(0.5);

    this.title = text({ fontStyle: '900' }).setText('COLOR PULSE');
    this.instruction = text({ fontStyle: '700', color: TEXT_MUTED }).setText('Match the color. Tap to shoot.');
    this.playButton = this.makeButton('PLAY');

    this.scoreText = text({ fontStyle: '900' }).setText('0');
    this.lives = Array.from({ length: this.session.config.startLives }, () => this.add.graphics());
    this.comboText = text({ fontStyle: '800' });
    this.hint = text({ fontStyle: '600', color: TEXT_MUTED }).setText('Tap when the ball color is at the top');

    this.overlayBg = this.add.rectangle(0, 0, 1, 1, BACKGROUND, 0.86).setOrigin(0);
    this.overlayTitle = text({ fontStyle: '900' }).setText('GAME OVER');
    this.overlayScoreLabel = text({ fontStyle: '700', color: TEXT_MUTED }).setText('FINAL SCORE');
    this.overlayScore = text({ fontStyle: '900' });
    this.overlayDetail = text({ fontStyle: '600', color: TEXT_MUTED });
    this.againButton = this.makeButton('PLAY AGAIN');
    this.overlay = this.add.container(0, 0, [
      this.overlayBg,
      this.overlayTitle,
      this.overlayScoreLabel,
      this.overlayScore,
      this.overlayDetail,
      this.againButton,
    ]);
    this.overlay.setDepth(10);

    this.version = this.add
      .text(0, 0, `v${APP_VERSION}`, { fontFamily: FONT_FAMILY, color: TEXT_MUTED })
      .setOrigin(1, 1)
      .setDepth(11);

    this.applyLayout(this.scale.width, this.scale.height);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize, this);
    this.game.events.on(Phaser.Core.Events.VISIBLE, this.onVisible, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize, this);
      this.game.events.off(Phaser.Core.Events.VISIBLE, this.onVisible, this);
    });

    // Single input router. pointerdown (touchstart on iOS), never pointerup.
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);

    this.exposeDebugHook();
    this.enterReady();
  }

  update(): void {
    this.session.advanceTo(performance.now());
    const rot = (this.session.snapshot().ringAngleDeg * Math.PI) / 180;
    this.ring.setRotation(rot);
    this.ringFx.setRotation(rot);
  }

  // ───────────────────────────── state transitions ─────────────────────────────

  private enterReady(): void {
    this.clearTransientFx();
    this.session.reset();
    this.setPhaseVisibility('ready');
    this.drawBall();
    this.drawLane();
    this.tweens.add({
      targets: this.playButton,
      scale: { from: 1, to: 1.06 },
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private enterPlaying(): void {
    this.setPhaseVisibility('playing');
    this.refreshHud();
    this.drawBall();
    this.drawLane();
  }

  private enterGameOver(): void {
    const s = this.session.snapshot();
    this.overlayScore.setText(`${s.score}`);
    this.overlayDetail.setText(`BEST COMBO ${s.bestCombo}`);
    this.setPhaseVisibility('gameover');
    this.overlay.setAlpha(0);
    this.againButton.setScale(0.9);
    this.restartAllowedAt = Number.POSITIVE_INFINITY;
    this.tweens.add({
      targets: this.overlay,
      alpha: 1,
      duration: FX.gameOverFadeMs,
      ease: 'Quad.easeOut',
      onComplete: () => {
        this.restartAllowedAt = performance.now() + FX.restartGuardMs;
      },
    });
    this.tweens.add({ targets: this.againButton, scale: 1, duration: 400, ease: 'Back.easeOut' });
  }

  private setPhaseVisibility(phase: Phase): void {
    const ready = phase === 'ready';
    const playing = phase === 'playing';
    this.title.setVisible(ready);
    this.instruction.setVisible(ready);
    this.playButton.setVisible(ready);
    this.scoreText.setVisible(!ready);
    for (const l of this.lives) l.setVisible(!ready);
    this.comboText.setVisible(playing && this.session.snapshot().combo >= 2);
    this.hint.setVisible(playing && this.session.snapshot().attempts < FX.hintAttempts);
    this.overlay.setVisible(phase === 'gameover');
  }

  // ─────────────────────────────────── input ───────────────────────────────────

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    const t = inputTimeMs(pointer, this.session.config.maxInputRewindMs);
    switch (this.session.currentPhase) {
      case 'ready':
        // Tap anywhere starts. The starting tap is never a shot.
        this.session.start(t);
        this.tweens.killTweensOf(this.playButton);
        this.enterPlaying();
        break;
      case 'playing': {
        const r = this.session.shoot(t);
        if (r.accepted) this.onShot(r);
        break;
      }
      case 'gameover':
        if (performance.now() >= this.restartAllowedAt && this.hitsButton(this.againButton, pointer)) {
          this.restart(t);
        }
        break;
    }
  }

  private restart(t: number): void {
    this.clearTransientFx();
    this.session.restart(t); // not a shot; arms the input lock
    this.enterPlaying();
  }

  private onVisible(): void {
    // Re-anchor the ring clock so resuming never jumps the ring.
    this.session.resync(performance.now());
  }

  // ─────────────────────────────────── feedback ──────────────────────────────────

  private onShot(r: ShotResult): void {
    const L = this.L;
    const shotColor = SECTOR_COLORS[r.targetIndex]!;
    const impactX = L.centerX;
    const impactY = L.ringY - L.ringRadius;

    // Immediate: ball pulse, HUD, next target colour.
    this.tweens.killTweensOf(this.ballRoot);
    this.ballRoot.setScale(1.3);
    this.tweens.add({ targets: this.ballRoot, scale: 1, duration: 220, ease: 'Back.easeOut' });
    this.refreshHud(r);
    this.drawBall();
    this.drawLane();
    this.addImpactMarker(r);

    // Projectile along the fixed upward direction (purely cosmetic).
    const proj = this.add.circle(impactX, L.ringY - L.ballRadius, L.ballRadius * 0.35, shotColor);
    this.fxLayer.add(proj);
    this.tweens.add({
      targets: proj,
      y: impactY,
      duration: FX.projectileMs,
      ease: 'Quad.easeIn',
      onComplete: () => {
        proj.destroy();
        this.showImpact(r, impactX, impactY);
      },
    });

    if (r.gameOver) {
      this.time.delayedCall(FX.gameOverDelayMs, () => this.enterGameOver());
    }
  }

  /**
   * Marks the exact ring spot that was under the shooter at the input moment.
   * The marker lives in ring-local space and rotates with the ring, so the
   * sector or gap that was actually hit stays marked while the ring moves on.
   */
  private addImpactMarker(r: ShotResult): void {
    const L = this.L;
    const theta = toScreenRadians(localAngleUnderShooter(r.ringAngleDeg));
    const marker = this.add.graphics({
      x: Math.cos(theta) * L.ringRadius,
      y: Math.sin(theta) * L.ringRadius,
    });
    // Shapes are drawn for the "up" orientation, then turned radially.
    marker.setRotation(theta + Math.PI / 2);
    const color = SECTOR_COLORS[r.targetIndex]!;
    const markColor = r.outcome === 'miss' ? MISS_RED : r.outcome === 'perfect' ? PERFECT_WHITE : color;
    if (r.outcome === 'miss') {
      const k = L.ringThickness * 0.7;
      marker.lineStyle(L.unit * 1, markColor, 1);
      marker.lineBetween(-k, -k, k, k).lineBetween(-k, k, k, -k);
    } else {
      marker.fillStyle(markColor, 1);
      marker.fillRoundedRect(-L.unit * 0.6, -L.ringThickness, L.unit * 1.2, L.ringThickness * 2, L.unit * 0.6);
    }
    this.ringFx.add(marker);
    this.tweens.add({
      targets: marker,
      alpha: 0,
      delay: FX.markerMs * 0.4,
      duration: FX.markerMs,
      ease: 'Quad.easeIn',
      onComplete: () => marker.destroy(),
    });
  }

  private showImpact(r: ShotResult, x: number, y: number): void {
    const L = this.L;
    const color = SECTOR_COLORS[r.targetIndex]!;

    if (r.outcome === 'miss') {
      this.flashScreen(MISS_RED, 0.22);
      this.cameras.main.shake(140, 0.006);
      this.floatText('MISS', toCssHex(MISS_RED), L.feedbackY, L.feedbackSize);
      this.loseLifeFx(r.lives);
      return;
    }

    const perfect = r.outcome === 'perfect';
    this.ringFlash(perfect ? PERFECT_WHITE : color, perfect ? 0.8 : 0.5);
    this.sparks.particleTint = color;
    this.sparks.explode(perfect ? 34 : 14, x, y);
    if (perfect) {
      this.sparks.particleTint = PERFECT_WHITE;
      this.sparks.explode(12, x, y);
      this.floatText(`PERFECT +${r.points}`, toCssHex(PERFECT_WHITE), L.feedbackY, L.feedbackSize);
    } else {
      this.floatText(`+${r.points}`, toCssHex(color), L.feedbackY, L.feedbackSize);
    }
  }

  private flashScreen(color: number, alpha: number): void {
    this.tweens.killTweensOf(this.bgFlash);
    this.bgFlash.setFillStyle(color, alpha).setAlpha(1);
    this.tweens.add({ targets: this.bgFlash, alpha: 0, duration: 220, ease: 'Quad.easeOut' });
  }

  private ringFlash(color: number, alpha: number): void {
    const L = this.L;
    const g = this.add.graphics({ x: L.centerX, y: L.ringY });
    g.lineStyle(L.ringThickness * 1.6, color, alpha);
    g.strokeCircle(0, 0, L.ringRadius);
    this.fxLayer.add(g);
    this.tweens.add({ targets: g, alpha: 0, scale: 1.06, duration: 260, ease: 'Quad.easeOut', onComplete: () => g.destroy() });
  }

  private floatText(msg: string, color: string, y: number, size: number): void {
    const t = this.add
      .text(this.L.centerX, y, msg, { fontFamily: FONT_FAMILY, fontStyle: '900', color })
      .setOrigin(0.5)
      .setFontSize(Math.round(size));
    this.fxLayer.add(t);
    t.setScale(0.7);
    this.tweens.add({ targets: t, scale: 1, duration: 140, ease: 'Back.easeOut' });
    this.tweens.add({
      targets: t,
      y: y - this.L.unit * 6,
      alpha: 0,
      delay: 200,
      duration: FX.floatMs - 200,
      ease: 'Quad.easeIn',
      onComplete: () => t.destroy(),
    });
  }

  private loseLifeFx(livesLeft: number): void {
    const dot = this.lives[livesLeft];
    if (!dot) return;
    const L = this.L;
    const burst = this.add.circle(dot.x, dot.y, L.lifeRadius * 1.2, MISS_RED, 0.9);
    this.fxLayer.add(burst);
    this.tweens.add({ targets: burst, scale: 3, alpha: 0, duration: 380, ease: 'Quad.easeOut', onComplete: () => burst.destroy() });
  }

  /** Stops every pending animation/timer and removes transient objects. */
  private clearTransientFx(): void {
    this.tweens.killAll();
    this.time.removeAllEvents();
    this.fxLayer.removeAll(true);
    this.ringFx.removeAll(true);
    this.sparks.killAll();
    this.cameras.main.resetFX();
    this.bgFlash.setAlpha(0);
    this.ballRoot.setScale(1);
    this.comboText.setScale(1);
    this.overlay.setAlpha(1);
    this.restartAllowedAt = Number.POSITIVE_INFINITY;
  }

  // ─────────────────────────────────── HUD ───────────────────────────────────

  private refreshHud(r?: ShotResult): void {
    const s = this.session.snapshot();
    this.scoreText.setText(`${s.score}`);
    this.drawLives(s.lives);

    const showCombo = s.phase === 'playing' && s.combo >= 2;
    this.comboText.setVisible(showCombo).setText(`COMBO ×${s.combo}`);
    if (showCombo && r && r.outcome !== 'miss') {
      this.tweens.killTweensOf(this.comboText);
      this.comboText.setScale(1.35);
      this.tweens.add({ targets: this.comboText, scale: 1, duration: 200, ease: 'Quad.easeOut' });
    }
    if (r && r.outcome !== 'miss') {
      this.tweens.killTweensOf(this.scoreText);
      this.scoreText.setScale(1.15);
      this.tweens.add({ targets: this.scoreText, scale: 1, duration: 160, ease: 'Quad.easeOut' });
    }
    this.hint.setVisible(s.phase === 'playing' && s.attempts < FX.hintAttempts);
  }

  private drawLives(livesLeft: number): void {
    const L = this.L;
    const n = this.lives.length;
    this.lives.forEach((g, i) => {
      g.clear();
      g.setPosition(L.centerX + (i - (n - 1) / 2) * L.lifeSpacing, L.livesY);
      if (i < livesLeft) {
        g.fillStyle(MISS_RED, 0.25).fillCircle(0, 0, L.lifeRadius * 1.5);
        g.fillStyle(MISS_RED, 1).fillCircle(0, 0, L.lifeRadius);
      } else {
        g.lineStyle(L.unit * 0.4, 0x4a5384, 1).strokeCircle(0, 0, L.lifeRadius);
      }
    });
  }

  // ─────────────────────────────────── drawing ──────────────────────────────────

  private drawRing(): void {
    const { ringRadius: r, ringThickness: t } = this.L;
    const cfg = this.session.config;
    const g = this.ring.clear();
    const band = (inner: number, outer: number, a0: number, a1: number, color: number, alpha: number) => {
      g.fillStyle(color, alpha);
      g.beginPath();
      g.arc(0, 0, outer, toScreenRadians(a0), toScreenRadians(a1), false);
      g.arc(0, 0, inner, toScreenRadians(a1), toScreenRadians(a0), true);
      g.closePath();
      g.fillPath();
    };
    for (const s of buildSectors(cfg.ring)) {
      const color = SECTOR_COLORS[s.index % SECTOR_COLORS.length]!;
      // Glow bands, solid core, inner highlight (filled annuli: no WebGL seams).
      band(r - t * 1.3, r + t * 1.3, s.start, s.end, color, 0.07);
      band(r - t * 0.9, r + t * 0.9, s.start, s.end, color, 0.14);
      band(r - t / 2, r + t / 2, s.start, s.end, color, 1);
      // Perfect zone: subtle bright band over the central 2×perfectHalfWindow.
      const p = cfg.perfectHalfWindowDeg;
      band(r - t / 2, r + t / 2, s.center - p, s.center + p, 0xffffff, 0.22);
      band(r - t * 0.11, r + t * 0.11, s.start, s.end, 0xffffff, 0.45);
    }
  }

  private drawBall(): void {
    const { ballRadius: r } = this.L;
    const color = SECTOR_COLORS[this.session.snapshot().targetIndex]!;
    const g = this.ball.clear();
    g.fillStyle(color, 0.08).fillCircle(0, 0, r * 2.4);
    g.fillStyle(color, 0.16).fillCircle(0, 0, r * 1.7);
    g.fillStyle(color, 0.35).fillCircle(0, 0, r * 1.25);
    g.fillStyle(color, 1).fillCircle(0, 0, r);
    g.fillStyle(0xffffff, 0.55).fillCircle(-r * 0.3, -r * 0.3, r * 0.32);
  }

  /** Fixed shooting direction: faint lane from the ball plus an arrow above the ring. */
  private drawLane(): void {
    const L = this.L;
    const color = SECTOR_COLORS[this.session.snapshot().targetIndex]!;
    const g = this.lane.clear();
    const top = L.ringY - L.ringRadius + L.ringThickness;
    const bottom = L.ringY - L.ballRadius * 1.8;
    const dash = L.unit * 1.6;
    g.lineStyle(L.unit * 0.5, color, 0.35);
    for (let y = bottom; y > top; y -= dash * 2) {
      g.lineBetween(L.centerX, y, L.centerX, Math.max(top, y - dash));
    }
    const s = L.indicatorSize;
    const tipY = L.indicatorY - s;
    g.fillStyle(0xffffff, 0.9);
    g.fillTriangle(L.centerX, tipY, L.centerX - s * 0.75, tipY + s, L.centerX + s * 0.75, tipY + s);
  }

  private makeButton(label: string): Phaser.GameObjects.Container {
    const bg = this.add.graphics();
    const txt = this.add
      .text(0, 0, label, { fontFamily: FONT_FAMILY, fontStyle: '900', color: TEXT_PRIMARY })
      .setOrigin(0.5);
    const c = this.add.container(0, 0, [bg, txt]);
    c.setData('bg', bg).setData('txt', txt);
    return c;
  }

  private layoutButton(c: Phaser.GameObjects.Container, y: number): void {
    const L = this.L;
    const bg = c.getData('bg') as Phaser.GameObjects.Graphics;
    const txt = c.getData('txt') as Phaser.GameObjects.Text;
    const w = L.buttonWidth;
    const h = L.buttonHeight;
    const accent = SECTOR_COLORS[0]!;
    c.setPosition(L.centerX, y);
    bg.clear();
    bg.fillStyle(accent, 0.12).fillRoundedRect(-w / 2 - L.unit, -h / 2 - L.unit, w + 2 * L.unit, h + 2 * L.unit, h / 2 + L.unit);
    bg.fillStyle(accent, 0.18).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    bg.lineStyle(L.unit * 0.7, accent, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    txt.setFontSize(L.buttonTextSize);
  }

  private hitsButton(c: Phaser.GameObjects.Container, p: Phaser.Input.Pointer): boolean {
    const L = this.L;
    // Generous touch target: the button plus a margin.
    const padX = L.buttonWidth / 2 + L.unit * 4;
    const padY = L.buttonHeight / 2 + L.unit * 4;
    return Math.abs(p.x - c.x) <= padX && Math.abs(p.y - c.y) <= padY;
  }

  private makeSparkTexture(): void {
    if (this.textures.exists(SPARK_TEXTURE)) return;
    const g = this.make.graphics({}, false);
    const R = 12;
    g.fillStyle(0xffffff, 0.25).fillCircle(R, R, R);
    g.fillStyle(0xffffff, 0.6).fillCircle(R, R, R * 0.6);
    g.fillStyle(0xffffff, 1).fillCircle(R, R, R * 0.3);
    g.generateTexture(SPARK_TEXTURE, R * 2, R * 2);
    g.destroy();
  }

  // ─────────────────────────────────── layout ───────────────────────────────────

  private onResize(gameSize: Phaser.Structs.Size): void {
    this.cameras.main.setSize(gameSize.width, gameSize.height);
    this.applyLayout(gameSize.width, gameSize.height);
  }

  private applyLayout(width: number, height: number): void {
    const L = (this.L = computeLayout(width, height));
    this.bgFlash.setSize(width, height);

    const glow = L.unit * 3;
    this.title.setPosition(L.centerX, L.titleY).setFontSize(L.titleSize);
    this.title.setPadding(glow * 2, glow * 2, glow * 2, glow * 2);
    this.title.setShadow(0, 0, toCssHex(SECTOR_COLORS[0]!), glow, false, true);
    this.instruction.setPosition(L.centerX, L.counterY).setFontSize(L.counterSize * 0.85);
    this.layoutButton(this.playButton, L.buttonY);

    this.scoreText.setPosition(L.centerX, L.scoreY).setFontSize(L.scoreSize);
    this.comboText.setPosition(L.centerX, L.counterY).setFontSize(L.counterSize);
    this.hint.setPosition(L.centerX, L.instructionY).setFontSize(L.instructionSize);

    this.ring.setPosition(L.centerX, L.ringY);
    this.ringFx.setPosition(L.centerX, L.ringY);
    this.drawRing();
    this.ballRoot.setPosition(L.centerX, L.ringY);
    this.drawBall();
    this.drawLane();
    this.drawLives(this.session.snapshot().lives);
    // Particle motion scales with the layout so bursts look the same at any DPR.
    this.sparks.updateConfig({
      speed: { min: L.unit * 25, max: L.unit * 80 },
      scale: { start: L.unit * 0.14, end: 0 },
    });

    this.overlayBg.setSize(width, height);
    this.overlayTitle.setPosition(L.centerX, L.overlayTitleY).setFontSize(L.titleSize);
    this.overlayScoreLabel.setPosition(L.centerX, L.overlayScoreY - L.scoreSize * 1.05).setFontSize(L.instructionSize);
    this.overlayScore.setPosition(L.centerX, L.overlayScoreY).setFontSize(L.scoreSize * 1.4);
    this.overlayDetail.setPosition(L.centerX, L.overlayDetailY).setFontSize(L.instructionSize);
    this.layoutButton(this.againButton, L.overlayButtonY);

    this.version.setPosition(width - L.margin, height - L.margin).setFontSize(L.versionSize);
  }

  /** Read-only state for automated smoke tests; enabled only with ?debug in the URL. */
  private exposeDebugHook(): void {
    if (!new URLSearchParams(window.location.search).has('debug')) return;
    (window as unknown as { __colorPulse?: unknown }).__colorPulse = {
      snapshot: () => this.session.snapshot(),
      config: this.session.config,
    };
  }
}
