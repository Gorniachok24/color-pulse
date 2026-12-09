import Phaser from 'phaser';
import { APP_VERSION } from '../core/version';
import { computeLayout, type Layout } from '../core/layout';
import {
  BACKGROUND,
  SECTOR_COLORS,
  TEXT_MUTED,
  TEXT_PRIMARY,
  toCssHex,
} from '../core/palette';
import { buildSectors, DEFAULT_RING, toScreenRadians } from '../core/ring';

/** Smoke-test spin speed; matches the GDD's initial gameplay speed. */
const RING_SPEED_DEG_PER_SEC = 80;

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';

/**
 * CP-001 technical smoke test. Rendering only — no gameplay rules.
 * Verifies: responsive portrait layout, procedural neon graphics,
 * per-frame animation and immediate pointer response.
 */
export class SmokeTestScene extends Phaser.Scene {
  private layout!: Layout;
  private ring!: Phaser.GameObjects.Graphics;
  private ballRoot!: Phaser.GameObjects.Container;
  private ball!: Phaser.GameObjects.Graphics;
  private title!: Phaser.GameObjects.Text;
  private instruction!: Phaser.GameObjects.Text;
  private counter!: Phaser.GameObjects.Text;
  private version!: Phaser.GameObjects.Text;
  private flash!: Phaser.GameObjects.Rectangle;

  private ringRotationDeg = 0;
  private taps = 0;
  private ballColorIndex = 0;

  constructor() {
    super('SmokeTest');
  }

  create(): void {
    this.cameras.main.setBackgroundColor(BACKGROUND);

    this.flash = this.add.rectangle(0, 0, 1, 1, 0xffffff, 0).setOrigin(0);
    this.ring = this.add.graphics();
    this.ball = this.add.graphics();
    this.ballRoot = this.add.container(0, 0, [this.ball]);

    this.title = this.add
      .text(0, 0, 'COLOR PULSE', { fontFamily: FONT_FAMILY, fontStyle: '900', color: TEXT_PRIMARY })
      .setOrigin(0.5);
    this.counter = this.add
      .text(0, 0, 'TAPS: 0', { fontFamily: FONT_FAMILY, fontStyle: '700', color: TEXT_PRIMARY })
      .setOrigin(0.5);
    this.instruction = this.add
      .text(0, 0, 'TAP TO TEST', { fontFamily: FONT_FAMILY, fontStyle: '700', color: TEXT_MUTED })
      .setOrigin(0.5);
    this.version = this.add
      .text(0, 0, `v${APP_VERSION}`, { fontFamily: FONT_FAMILY, color: TEXT_MUTED })
      .setOrigin(1, 1);

    this.tweens.add({
      targets: this.instruction,
      alpha: { from: 1, to: 0.35 },
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.applyLayout(this.scale.width, this.scale.height);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize, this);
    });

    // pointerdown (touchstart on iOS) — never wait for pointerup/click.
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onTap, this);
  }

  update(_time: number, deltaMs: number): void {
    // Clamp delta so a backgrounded tab does not jump the ring on resume.
    const dt = Math.min(deltaMs, 100) / 1000;
    this.ringRotationDeg = (this.ringRotationDeg + RING_SPEED_DEG_PER_SEC * dt) % 360;
    this.ring.setRotation((this.ringRotationDeg * Math.PI) / 180);
  }

  private onResize(gameSize: Phaser.Structs.Size): void {
    this.cameras.main.setSize(gameSize.width, gameSize.height);
    this.applyLayout(gameSize.width, gameSize.height);
  }

  private applyLayout(width: number, height: number): void {
    const L = (this.layout = computeLayout(width, height));

    this.flash.setSize(width, height);

    const glow = L.unit * 3;
    this.title.setPosition(L.centerX, L.titleY).setFontSize(L.titleSize);
    // Pad the text canvas so the blurred glow is not clipped into a box.
    this.title.setPadding(glow * 2, glow * 2, glow * 2, glow * 2);
    this.title.setShadow(0, 0, toCssHex(SECTOR_COLORS[0]!), glow, false, true);

    this.counter.setPosition(L.centerX, L.counterY).setFontSize(L.counterSize);
    this.instruction.setPosition(L.centerX, L.instructionY).setFontSize(L.instructionSize);
    this.version
      .setPosition(width - L.margin, height - L.margin)
      .setFontSize(L.versionSize);

    this.ring.setPosition(L.centerX, L.ringY);
    this.drawRing();

    this.ballRoot.setPosition(L.centerX, L.ringY);
    this.drawBall();
  }

  private drawRing(): void {
    const { ringRadius: r, ringThickness: t } = this.layout;
    const g = this.ring.clear();
    for (const sector of buildSectors(DEFAULT_RING)) {
      const color = SECTOR_COLORS[sector.index % SECTOR_COLORS.length]!;
      const a0 = toScreenRadians(sector.start);
      const a1 = toScreenRadians(sector.end);
      // Procedural glow: wide translucent bands under a solid core and a
      // bright inner highlight. Filled annuli (not wide strokes) avoid the
      // seam artefacts translucent thick strokes produce in WebGL.
      const bands: Array<[number, number, number]> = [
        [t * 2.6, color, 0.07],
        [t * 1.8, color, 0.14],
        [t, color, 1],
        [t * 0.22, 0xffffff, 0.5],
      ];
      for (const [width, c, alpha] of bands) {
        g.fillStyle(c, alpha);
        g.beginPath();
        g.arc(0, 0, r + width / 2, a0, a1, false);
        g.arc(0, 0, r - width / 2, a1, a0, true);
        g.closePath();
        g.fillPath();
      }
    }
  }

  private drawBall(): void {
    const { ballRadius: r } = this.layout;
    const color = SECTOR_COLORS[this.ballColorIndex]!;
    const g = this.ball.clear();
    g.fillStyle(color, 0.08).fillCircle(0, 0, r * 2.4);
    g.fillStyle(color, 0.16).fillCircle(0, 0, r * 1.7);
    g.fillStyle(color, 0.35).fillCircle(0, 0, r * 1.25);
    g.fillStyle(color, 1).fillCircle(0, 0, r);
    g.fillStyle(0xffffff, 0.55).fillCircle(-r * 0.3, -r * 0.3, r * 0.32);
  }

  private onTap(): void {
    this.taps += 1;
    this.counter.setText(`TAPS: ${this.taps}`);

    const color = SECTOR_COLORS[this.ballColorIndex]!;
    this.spawnShockwave(color);

    // Advance ball colour so every tap is visibly distinct.
    this.ballColorIndex = (this.ballColorIndex + 1) % SECTOR_COLORS.length;
    this.drawBall();

    this.tweens.killTweensOf([this.ballRoot, this.counter, this.flash]);

    this.ballRoot.setScale(1.45);
    this.tweens.add({ targets: this.ballRoot, scale: 1, duration: 260, ease: 'Back.easeOut' });

    this.counter.setScale(1.3);
    this.tweens.add({ targets: this.counter, scale: 1, duration: 200, ease: 'Quad.easeOut' });

    this.flash.setFillStyle(color, 0.12);
    this.flash.setAlpha(1);
    this.tweens.add({ targets: this.flash, alpha: 0, duration: 180, ease: 'Quad.easeOut' });
  }

  private spawnShockwave(color: number): void {
    const L = this.layout;
    const wave = this.add.graphics({ x: L.centerX, y: L.ringY });
    wave.lineStyle(L.ringThickness * 0.5, color, 1);
    wave.strokeCircle(0, 0, L.ballRadius);
    this.tweens.add({
      targets: wave,
      scale: (L.ringRadius * 1.6) / L.ballRadius,
      alpha: 0,
      duration: 450,
      ease: 'Cubic.easeOut',
      onComplete: () => wave.destroy(),
    });
  }
}
