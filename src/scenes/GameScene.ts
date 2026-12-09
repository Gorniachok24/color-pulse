import Phaser from 'phaser';
import { APP_VERSION } from '../core/version';
import { computeLayout, type Layout } from '../core/layout';
import { BACKGROUND, HEART_LOST, HEART_LOST_EDGE, HEART_RED, SECTOR_COLORS, TEXT_MUTED, TEXT_PRIMARY, toCssHex } from '../core/palette';
import { buildSectors, toScreenRadians } from '../core/ring';
import { GameSession, type Phase, type ShotResult } from '../core/session';
import { FEEDBACK, resolveFeedback, type FeedbackConfig } from '../feedback/config';
import { countUpValue } from '../feedback/math';
import { drawHeart, FeedbackFx } from '../fx/FeedbackFx';
import { AudioFeedback } from '../audio/AudioFeedback';
import type { LoadedBalance } from '../config/loadBalance';
import { loadSoundEnabled, saveSoundEnabled } from '../audio/soundPreference';

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';

/** Number of attempts during which the on-screen hint is shown. */
/** User-activation events on which iOS lets audio start (see onGestureEnd). */
const GESTURE_END_EVENTS = ['touchend', 'pointerup', 'mouseup', 'click', 'keydown'] as const;
const HINT_ATTEMPTS = 3;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** Picks the most accurate timestamp for an input event (see docs/TECH.md). */
function inputTimeMs(pointer: Phaser.Input.Pointer, maxAgeMs: number): number {
  const now = performance.now();
  const ts = (pointer.event as Event | undefined)?.timeStamp;
  if (typeof ts === 'number' && Number.isFinite(ts) && ts <= now && now - ts <= maxAgeMs) return ts;
  return now;
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The only gameplay scene. It owns no rules: it forwards input timestamps to
 * GameSession and renders the session state and shot results. Transient VFX
 * live in FeedbackFx; sound in AudioFeedback.
 */
export class GameScene extends Phaser.Scene {
  private session!: GameSession;
  private L!: Layout;
  private fb: FeedbackConfig = FEEDBACK;
  private reducedMotion = false;
  private fx!: FeedbackFx;
  private audio!: AudioFeedback;
  private audioRequested = false;

  // World
  private ring!: Phaser.GameObjects.Graphics;
  private lane!: Phaser.GameObjects.Graphics;
  private ballRoot!: Phaser.GameObjects.Container;
  /** Tap squash layer (input reaction). */
  private ballPunch!: Phaser.GameObjects.Container;
  /** Idle breathing layer. */
  private ballBreath!: Phaser.GameObjects.Container;
  private ballGlow!: Phaser.GameObjects.Graphics;
  private ballCore!: Phaser.GameObjects.Graphics;
  private breathTween: Phaser.Tweens.Tween | null = null;
  private glowTween: Phaser.Tweens.Tween | null = null;

  // READY
  private title!: Phaser.GameObjects.Text;
  private instruction!: Phaser.GameObjects.Text;
  private playButton!: Phaser.GameObjects.Container;

  // PLAYING HUD
  private scoreText!: Phaser.GameObjects.Text;
  private lives!: Phaser.GameObjects.Graphics[];
  private comboText!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private soundIcon!: Phaser.GameObjects.Graphics;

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
  private mql: MediaQueryList | null = null;
  private readonly onMotionPref = () => this.applyMotionPreference();
  /**
   * iOS only starts audio inside a user-activation event (touchend / pointerup
   * / click), not in touchstart where Phaser delivers taps. Capture-phase
   * listeners on the document make sure every such event gets a chance.
   */
  private readonly onGestureEnd = (e: Event) => {
    if (!this.audioRequested) return;
    this.audio.unlock(e.type);
    if (this.debugTestPending) {
      this.debugTestPending = false;
      this.audio.play('perfect');
    }
  };
  private readonly debug = new URLSearchParams(window.location.search).has('debug');
  private debugPanel: Phaser.GameObjects.Text | null = null;
  private debugTestPending = false;
  private debugNextRefresh = 0;

  /** Balance loaded once at boot (immutable; reused by every restart). */
  constructor(private readonly balance: LoadedBalance) {
    super('Game');
  }

  create(): void {
    this.session = new GameSession(this.balance.config);
    this.cameras.main.setBackgroundColor(BACKGROUND);

    this.audio = new AudioFeedback({
      masterGain: FEEDBACK.audio.masterGain,
      sounds: FEEDBACK.audio.sounds,
      sessionType: FEEDBACK.audio.sessionType,
      rebuildAfterFailedResumes: FEEDBACK.audio.rebuildAfterFailedResumes,
      enabled: loadSoundEnabled(safeStorage()),
    });

    this.ring = this.add.graphics().setDepth(1);
    this.lane = this.add.graphics().setDepth(1);
    this.ballGlow = this.add.graphics();
    this.ballCore = this.add.graphics();
    this.ballBreath = this.add.container(0, 0, [this.ballGlow, this.ballCore]);
    this.ballPunch = this.add.container(0, 0, [this.ballBreath]);
    this.ballRoot = this.add.container(0, 0, [this.ballPunch]).setDepth(3);
    this.fx = new FeedbackFx(this, this.fb, this.session.config.ring);

    const text = (style: Phaser.Types.GameObjects.Text.TextStyle) =>
      this.add
        .text(0, 0, '', { fontFamily: FONT_FAMILY, color: TEXT_PRIMARY, ...style })
        .setOrigin(0.5)
        .setDepth(4);

    this.title = text({ fontStyle: '900' }).setText('COLOR PULSE');
    this.instruction = text({ fontStyle: '700', color: TEXT_MUTED }).setText('Match the color. Tap to shoot.');
    this.playButton = this.makeButton('PLAY').setDepth(4);

    this.scoreText = text({ fontStyle: '900' }).setText('0');
    this.lives = Array.from({ length: this.session.config.startLives }, () => this.add.graphics().setDepth(4));
    this.comboText = text({ fontStyle: '800' });
    this.hint = text({ fontStyle: '600', color: TEXT_MUTED }).setText('Tap when the ball color is at the top');
    this.soundIcon = this.add.graphics().setDepth(13);

    this.overlayBg = this.add.rectangle(0, 0, 1, 1, BACKGROUND, 0.88).setOrigin(0);
    this.overlayTitle = text({ fontStyle: '900' }).setText('GAME OVER');
    this.overlayScoreLabel = text({ fontStyle: '700', color: TEXT_MUTED }).setText('FINAL SCORE');
    this.overlayScore = text({ fontStyle: '900' });
    this.overlayDetail = text({ fontStyle: '700', color: TEXT_MUTED });
    this.againButton = this.makeButton('PLAY AGAIN');
    this.overlay = this.add
      .container(0, 0, [
        this.overlayBg,
        this.overlayTitle,
        this.overlayScoreLabel,
        this.overlayScore,
        this.overlayDetail,
        this.againButton,
      ])
      .setDepth(10);

    this.version = this.add
      .text(0, 0, `v${APP_VERSION}`, { fontFamily: FONT_FAMILY, color: TEXT_MUTED })
      .setOrigin(1, 1)
      .setDepth(13);

    this.mql = window.matchMedia?.(REDUCED_MOTION_QUERY) ?? null;
    this.reducedMotion = this.mql?.matches ?? false;
    this.fb = resolveFeedback(FEEDBACK, { reducedMotion: this.reducedMotion });
    this.fx.setConfig(this.fb);
    this.mql?.addEventListener?.('change', this.onMotionPref);

    this.applyLayout(this.scale.width, this.scale.height);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize, this);
    this.game.events.on(Phaser.Core.Events.VISIBLE, this.onVisible, this);
    for (const type of GESTURE_END_EVENTS) document.addEventListener(type, this.onGestureEnd, true);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize, this);
      this.game.events.off(Phaser.Core.Events.VISIBLE, this.onVisible, this);
      this.mql?.removeEventListener?.('change', this.onMotionPref);
      for (const type of GESTURE_END_EVENTS) document.removeEventListener(type, this.onGestureEnd, true);
    });

    // Single input router. pointerdown (touchstart on iOS), never pointerup.
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);

    this.exposeDebugHook();
    this.createDebugPanel();
    this.layoutDebugPanel();
    this.enterReady();
  }

  update(): void {
    this.session.advanceTo(performance.now());
    if (this.debugPanel && performance.now() >= this.debugNextRefresh) this.refreshDebugPanel();
    const rot = (this.session.snapshot().ringAngleDeg * Math.PI) / 180;
    this.ring.setRotation(rot);
    this.fx.setRotation(rot);
  }

  // ───────────────────────────── state transitions ─────────────────────────────

  private enterReady(): void {
    this.clearSessionFx();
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

  /** Staged presentation: dim → title → score count-up → best combo → button. */
  private enterGameOver(): void {
    const s = this.session.snapshot();
    const g = this.fb.gameOver;
    const L = this.L;
    this.setPhaseVisibility('gameover');
    this.audio.play('gameOver');
    this.restartAllowedAt = Number.POSITIVE_INFINITY;
    this.stopIdle();

    this.overlayBg.setAlpha(0);
    for (const o of [this.overlayTitle, this.overlayScoreLabel, this.overlayScore, this.overlayDetail, this.againButton]) {
      o.setAlpha(0);
    }
    this.overlayScore.setText('0');
    this.overlayDetail.setText(`BEST COMBO ${s.bestCombo}`);

    const at = (ms: number, fn: () => void) => this.time.delayedCall(ms, fn);
    const popIn = (o: Phaser.GameObjects.Text | Phaser.GameObjects.Container, from = 0.85) => {
      o.setScale(from);
      this.tweens.add({ targets: o, alpha: 1, scale: 1, duration: g.elementInMs, ease: 'Back.easeOut' });
    };

    this.tweens.add({ targets: this.overlayBg, alpha: 1, delay: g.dimAtMs, duration: g.dimMs, ease: 'Quad.easeOut' });
    at(g.titleAtMs, () => popIn(this.overlayTitle, 1.15));
    at(g.scoreAtMs, () => {
      popIn(this.overlayScoreLabel, 1);
      popIn(this.overlayScore, 0.7);
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: g.countUpMs,
        onUpdate: (tw) => this.overlayScore.setText(`${countUpValue(s.score, tw.getValue() ?? 0)}`),
        onComplete: () => this.overlayScore.setText(`${s.score}`),
      });
      this.fx.confetti(L.centerX, L.overlayScoreY, L.unit * 30);
    });
    at(g.comboAtMs, () => popIn(this.overlayDetail, 1));
    at(g.buttonAtMs, () => {
      popIn(this.againButton, 0.6);
      this.restartAllowedAt = performance.now() + g.restartGuardMs;
    });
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
    this.hint.setVisible(playing && this.session.snapshot().attempts < HINT_ATTEMPTS);
    this.overlay.setVisible(phase === 'gameover');
  }

  // ─────────────────────────────────── input ───────────────────────────────────

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    // ?debug only: tapping the audio panel plays a test sound, never a shot.
    if (this.debugPanel && this.debugPanel.getBounds().contains(pointer.x, pointer.y)) {
      this.audioRequested = true;
      this.audio.unlock('pointerdown');
      if (this.audio.isRunning) this.audio.play('perfect');
      else this.debugTestPending = true; // retried on touchend (iOS activation)
      return;
    }
    // Sound toggle works in every phase and is never a shot.
    if (this.hitsSoundToggle(pointer)) {
      this.toggleSound();
      return;
    }
    const t = inputTimeMs(pointer, this.session.config.maxInputRewindMs);
    switch (this.session.currentPhase) {
      case 'ready':
        // Tap anywhere starts. The starting tap is never a shot.
        this.audioRequested = true;
        this.audio.unlock('pointerdown');
        this.session.start(t);
        this.tweens.killTweensOf(this.playButton);
        this.playButton.setScale(1);
        this.enterPlaying();
        break;
      case 'playing': {
        const r = this.session.shoot(t);
        if (r.accepted) {
          this.audio.unlock('pointerdown'); // no-op while running
          this.onShot(r);
        }
        break;
      }
      case 'gameover':
        if (performance.now() >= this.restartAllowedAt && this.hitsButton(this.againButton, pointer)) {
          this.audio.unlock('pointerdown');
          this.restart(t);
        }
        break;
    }
  }

  private restart(t: number): void {
    this.clearSessionFx();
    this.session.restart(t); // not a shot; arms the input lock
    this.enterPlaying();
  }

  private toggleSound(): void {
    const on = !this.audio.isEnabled;
    this.audio.setEnabled(on);
    saveSoundEnabled(safeStorage(), on);
    if (on) {
      this.audioRequested = true;
      this.audio.unlock('pointerdown');
    }
    this.drawSoundIcon();
  }

  private onVisible(): void {
    // Re-anchor the ring clock so resuming never jumps the ring.
    this.session.resync(performance.now());
    // iOS suspends/interrupts audio in the background; try to resume now and
    // again on the next gesture (onGestureEnd) if the system refuses.
    this.audio.onVisible();
  }

  private applyMotionPreference(): void {
    this.reducedMotion = this.mql?.matches ?? false;
    this.fb = resolveFeedback(FEEDBACK, { reducedMotion: this.reducedMotion });
    this.fx.setConfig(this.fb);
    if (this.session.currentPhase !== 'gameover') this.startIdle();
  }

  // ─────────────────────────────────── feedback ──────────────────────────────────

  private onShot(r: ShotResult): void {
    // 1. Immediate input reaction (before anything else).
    this.tapSquash();
    this.refreshHud(r);
    this.drawBall();
    this.drawLane();

    // 2. Sound right away; it never affects the result.
    this.audio.play(r.outcome === 'miss' ? 'miss' : r.outcome);

    // 3. Projectile along the fixed upward direction (cosmetic), then impact.
    const L = this.L;
    const shotColor = SECTOR_COLORS[r.targetIndex]!;
    const proj = this.add
      .circle(L.centerX, L.ringY - L.ballRadius, L.ballRadius * 0.35, shotColor)
      .setDepth(3);
    this.tweens.add({
      targets: proj,
      y: L.ringY - L.ringRadius,
      duration: this.fb.projectileMs,
      ease: 'Quad.easeIn',
      onComplete: () => proj.destroy(),
    });
    this.fx.shot(r, this.session.snapshot().ringAngleDeg);

    if (r.outcome === 'miss') {
      const heart = this.lives[r.lives];
      if (heart) this.fx.loseLife(heart.x, heart.y, this.heartWidth);
    }
    if (r.gameOver) this.time.delayedCall(this.fb.gameOver.delayMs, () => this.enterGameOver());
  }

  /** Squash to 0.90 and spring back with overshoot (~120 ms). Overrides idle. */
  private tapSquash(): void {
    const tp = this.fb.tap;
    this.tweens.killTweensOf(this.ballPunch);
    this.breathTween?.pause();
    this.glowTween?.pause();
    this.ballBreath.setScale(1);
    this.ballGlow.setAlpha(1);
    this.tweens.add({
      targets: this.ballPunch,
      scale: tp.squashScale,
      duration: tp.squashMs,
      ease: 'Quad.easeOut',
      onComplete: () =>
        this.tweens.add({
          targets: this.ballPunch,
          scale: 1,
          duration: tp.recoverMs,
          ease: 'Back.easeOut',
          easeParams: [3],
          onComplete: () => this.resumeIdle(),
        }),
    });
  }

  /** Idle breathing (scale + glow). One tween each; never stacked. */
  private startIdle(): void {
    this.stopIdle();
    const i = this.fb.idle;
    this.breathTween = this.tweens.add({
      targets: this.ballBreath,
      scale: { from: 1, to: i.scaleMax },
      duration: i.cycleMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    this.glowTween = this.tweens.add({
      targets: this.ballGlow,
      alpha: { from: i.glowAlpha[1], to: i.glowAlpha[0] },
      duration: i.cycleMs / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private resumeIdle(): void {
    if (this.breathTween && this.glowTween) {
      this.breathTween.restart();
      this.glowTween.restart();
    } else {
      this.startIdle();
    }
  }

  private stopIdle(): void {
    this.breathTween?.remove();
    this.glowTween?.remove();
    this.breathTween = null;
    this.glowTween = null;
    this.ballBreath.setScale(1);
    this.ballGlow.setAlpha(1);
  }

  /** Stops every pending animation/timer/effect of the previous session. */
  private clearSessionFx(): void {
    this.tweens.killAll();
    this.time.removeAllEvents();
    this.fx.clear();
    this.breathTween = null;
    this.glowTween = null;
    this.ballPunch.setScale(1);
    this.ballBreath.setScale(1);
    this.comboText.setScale(1);
    this.scoreText.setScale(1);
    this.overlay.setAlpha(1);
    this.restartAllowedAt = Number.POSITIVE_INFINITY;
    this.startIdle();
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
      this.scoreText.setScale(r.outcome === 'perfect' ? 1.22 : 1.12);
      this.tweens.add({ targets: this.scoreText, scale: 1, duration: 180, ease: 'Quad.easeOut' });
    }
    this.hint.setVisible(s.phase === 'playing' && s.attempts < HINT_ATTEMPTS);
  }

  /** Heart width in the lives HUD. */
  private get heartWidth(): number {
    return this.L.heartWidth;
  }

  private drawLives(livesLeft: number): void {
    const L = this.L;
    const n = this.lives.length;
    const w = this.heartWidth;
    this.lives.forEach((g, i) => {
      g.clear();
      g.setPosition(L.centerX + (i - (n - 1) / 2) * L.lifeSpacing, L.livesY);
      if (i < livesLeft) {
        drawHeart(g, w * 1.35, HEART_RED, 0.22); // soft neon glow
        drawHeart(g, w, HEART_RED, 1);
        // Small highlight on the left lobe for depth.
        g.fillStyle(0xffffff, 0.35).fillCircle(-w * 0.2, -w * 0.16, w * 0.08);
      } else {
        drawHeart(g, w, HEART_LOST, 1, { color: HEART_LOST_EDGE, width: Math.max(1, L.unit * 0.35) });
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
      // Depth: wide soft halo, inner shadow edge, solid core, highlight.
      band(r - t * 1.6, r + t * 1.6, s.start, s.end, color, 0.05);
      band(r - t * 1.15, r + t * 1.15, s.start, s.end, color, 0.12);
      band(r - t / 2, r + t / 2, s.start, s.end, color, 1);
      band(r - t / 2, r - t * 0.3, s.start, s.end, 0x000000, 0.18);
      // Perfect zone: subtle bright band over the central 2×perfectHalfWindow.
      const p = cfg.perfectHalfWindowDeg;
      band(r - t / 2, r + t / 2, s.center - p, s.center + p, 0xffffff, 0.22);
      band(r + t * 0.05, r + t * 0.25, s.start, s.end, 0xffffff, 0.5);
    }
  }

  private drawBall(): void {
    const { ballRadius: r } = this.L;
    const color = SECTOR_COLORS[this.session.snapshot().targetIndex]!;
    const glow = this.ballGlow.clear();
    glow.fillStyle(color, 0.07).fillCircle(0, 0, r * 2.6);
    glow.fillStyle(color, 0.14).fillCircle(0, 0, r * 1.85);
    glow.fillStyle(color, 0.3).fillCircle(0, 0, r * 1.3);
    const core = this.ballCore.clear();
    core.fillStyle(color, 1).fillCircle(0, 0, r);
    core.fillStyle(0xffffff, 0.18).fillCircle(0, 0, r * 0.75);
    core.fillStyle(0xffffff, 0.6).fillCircle(-r * 0.3, -r * 0.3, r * 0.3);
  }

  /** Fixed shooting direction: faint lane from the ball plus an arrow above the ring. */
  private drawLane(): void {
    const L = this.L;
    const color = SECTOR_COLORS[this.session.snapshot().targetIndex]!;
    const g = this.lane.clear();
    const top = L.ringY - L.ringRadius + L.ringThickness;
    const bottom = L.ringY - L.ballRadius * 2;
    const dash = L.unit * 1.6;
    g.lineStyle(L.unit * 0.5, color, 0.35);
    for (let y = bottom; y > top; y -= dash * 2) {
      g.lineBetween(L.centerX, y, L.centerX, Math.max(top, y - dash));
    }
    const s = L.indicatorSize;
    const tipY = L.indicatorY - s;
    g.fillStyle(0xffffff, 0.15).fillTriangle(L.centerX, tipY - s * 0.4, L.centerX - s, tipY + s * 1.2, L.centerX + s, tipY + s * 1.2);
    g.fillStyle(0xffffff, 0.95).fillTriangle(L.centerX, tipY, L.centerX - s * 0.75, tipY + s, L.centerX + s * 0.75, tipY + s);
  }

  private drawSoundIcon(): void {
    const L = this.L;
    const s = L.soundSize;
    const on = this.audio.isEnabled;
    const g = this.soundIcon.clear().setPosition(L.soundX, L.soundY);
    const c = on ? 0xf4f6ff : 0x7c86b8;
    g.fillStyle(0xffffff, 0.06).fillCircle(0, 0, s * 0.75);
    g.fillStyle(c, 1);
    g.fillRect(-s * 0.38, -s * 0.13, s * 0.16, s * 0.26);
    g.fillTriangle(-s * 0.24, -s * 0.13, -s * 0.02, -s * 0.32, -s * 0.02, s * 0.32);
    g.fillTriangle(-s * 0.24, s * 0.13, -s * 0.24, -s * 0.13, -s * 0.02, s * 0.32);
    g.lineStyle(Math.max(1, L.unit * 0.55), c, 1);
    if (on) {
      g.beginPath().arc(0, 0, s * 0.18, -0.9, 0.9).strokePath();
      g.beginPath().arc(0, 0, s * 0.32, -0.9, 0.9).strokePath();
    } else {
      g.lineBetween(s * 0.1, -s * 0.14, s * 0.36, s * 0.14);
      g.lineBetween(s * 0.1, s * 0.14, s * 0.36, -s * 0.14);
    }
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
    const padX = L.buttonWidth / 2 + L.unit * 4;
    const padY = L.buttonHeight / 2 + L.unit * 4;
    return Math.abs(p.x - c.x) <= padX && Math.abs(p.y - c.y) <= padY;
  }

  private hitsSoundToggle(p: Phaser.Input.Pointer): boolean {
    const L = this.L;
    return Math.hypot(p.x - L.soundX, p.y - L.soundY) <= L.soundSize * 0.9;
  }

  // ─────────────────────────────────── layout ───────────────────────────────────

  private onResize(gameSize: Phaser.Structs.Size): void {
    this.cameras.main.setSize(gameSize.width, gameSize.height);
    this.applyLayout(gameSize.width, gameSize.height);
  }

  private applyLayout(width: number, height: number): void {
    const L = (this.L = computeLayout(width, height));
    const dpr = 1 / (this.scale.zoom || 1);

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
    this.drawRing();
    this.ballRoot.setPosition(L.centerX, L.ringY);
    this.drawBall();
    this.drawLane();
    this.drawLives(this.session.snapshot().lives);
    this.drawSoundIcon();
    this.fx.layout(L, dpr);

    this.overlayBg.setSize(width, height);
    this.overlayTitle.setPosition(L.centerX, L.overlayTitleY).setFontSize(L.titleSize);
    this.overlayScoreLabel
      .setPosition(L.centerX, L.overlayScoreY - L.scoreSize * 1.05)
      .setFontSize(L.instructionSize);
    this.overlayScore.setPosition(L.centerX, L.overlayScoreY).setFontSize(L.scoreSize * 1.4);
    this.overlayDetail.setPosition(L.centerX, L.overlayDetailY).setFontSize(L.instructionSize);
    this.layoutButton(this.againButton, L.overlayButtonY);

    this.version.setPosition(width - L.margin, height - L.margin).setFontSize(L.versionSize);
    this.layoutDebugPanel();
  }

  /** Read-only state for automated smoke tests; enabled only with ?debug in the URL. */
  private exposeDebugHook(): void {
    if (!new URLSearchParams(window.location.search).has('debug')) return;
    (window as unknown as { __colorPulse?: unknown }).__colorPulse = {
      snapshot: () => this.session.snapshot(),
      config: this.session.config,
      stats: () => ({
        ...this.fx.stats(),
        tweens: this.tweens.getTweens().length,
        reducedMotion: this.reducedMotion,
        restartAllowed: performance.now() >= this.restartAllowedAt,
        audio: { state: this.audio.state, enabled: this.audio.isEnabled, played: this.audio.played },
      }),
      audio: () => this.audio.diagnostics,
      balance: () => this.balance.diagnostics,
      debugPanel: () => (this.debugPanel ? this.debugPanel.getBounds() : null),
    };
  }

  /** ?debug only: on-screen audio diagnostics, readable on the iPhone itself. */
  private createDebugPanel(): void {
    if (!this.debug) return;
    this.debugPanel = this.add
      .text(0, 0, '', {
        fontFamily: 'ui-monospace, Menlo, monospace',
        color: '#c8ffe9',
        backgroundColor: 'rgba(5,8,24,0.82)',
      })
      .setOrigin(0, 1)
      .setDepth(30);
  }

  private layoutDebugPanel(): void {
    if (!this.debugPanel) return;
    const L = this.L;
    const pad = Math.round(L.unit * 1.2);
    this.debugPanel
      .setFontSize(Math.max(9, Math.round(L.unit * 2.5)))
      .setPadding(pad, pad, pad, pad)
      .setWordWrapWidth(L.width * 0.92, true)
      .setPosition(L.margin, L.height - L.margin);
    this.refreshDebugPanel();
  }

  private refreshDebugPanel(): void {
    if (!this.debugPanel) return;
    this.debugNextRefresh = performance.now() + 250;
    const d = this.audio.diagnostics;
    const b = this.balance.diagnostics;
    const c = this.session.config;
    this.debugPanel.setText(
      [
        `CONFIG ${b.profile}${b.requested !== b.profile ? ` (asked ${b.requested})` : ''} · ${b.configId} · schema ${b.schemaVersion}`,
        `source ${b.source} · ${b.status} · ${b.loadMs} ms${b.unknownProfile ? ` · unknown "${b.unknownProfile}"` : ''}`,
        ...(b.fallbackReason ? [`fallback: ${b.fallbackReason}`] : []),
        `lives ${c.startLives} · speed ${c.startSpeedDegPerSec}+${c.speedStepDegPerSec}→${c.maxSpeedDegPerSec}°/s`,
        `score ${c.scoreHit}/${c.scorePerfect} · ±${c.perfectHalfWindowDeg}°/±${c.hitHalfWindowDeg}° · lock ${c.inputLockMs} ms`,
        `AUDIO ${d.state} · sound ${d.enabled ? 'ON' : 'OFF'} · session ${d.session}`,
        `unlock ${d.unlockAttempts} (ok ${d.resumeOk} / fail ${d.resumeFailed}) · ctx #${d.contextsCreated}`,
        `last: ${d.lastUnlock}`,
        `play ${d.played}/${d.playAttempts} · skip ${d.lastSkip}`,
        `err ${d.lastError}`,
        ...d.log.slice(-3),
        '[ tap here: test sound ]',
      ].join('\n'),
    );
  }
}
