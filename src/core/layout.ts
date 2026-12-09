/**
 * Portrait layout, in game (backing-store) pixels.
 * Pure function so it can be unit-tested and shared by all scenes.
 */
export interface Layout {
  readonly width: number;
  readonly height: number;
  /** Base unit: 1% of the usable portrait column width. */
  readonly unit: number;
  readonly centerX: number;
  readonly margin: number;

  // READY
  readonly titleY: number;
  readonly titleSize: number;

  // PLAYING HUD
  readonly scoreY: number;
  readonly scoreSize: number;
  readonly livesY: number;
  readonly lifeRadius: number;
  readonly lifeSpacing: number;
  /** Width of one heart in the lives HUD. */
  readonly heartWidth: number;
  /** Floating feedback text (+10 / PERFECT) start line, between HUD and ring. */
  readonly feedbackY: number;
  readonly feedbackSize: number;
  /** Upper bound floating text may rise to (below the lives row). */
  readonly feedbackTopY: number;

  // Sound toggle (top-right)
  readonly soundX: number;
  readonly soundY: number;
  readonly soundSize: number;

  // Ring & ball
  readonly ringY: number;
  readonly ringRadius: number;
  readonly ringThickness: number;
  readonly ballRadius: number;
  /** Y of the shooting-direction indicator tip (above the ring). */
  readonly indicatorY: number;
  readonly indicatorSize: number;

  // Below the ring
  readonly counterY: number;
  readonly counterSize: number;
  readonly instructionY: number;
  readonly instructionSize: number;

  // Buttons / overlays
  readonly buttonY: number;
  readonly buttonWidth: number;
  readonly buttonHeight: number;
  readonly buttonTextSize: number;
  readonly overlayTitleY: number;
  readonly overlayScoreY: number;
  readonly overlayDetailY: number;
  readonly overlayButtonY: number;

  readonly versionSize: number;
}

/** Narrowest portrait aspect we design for (width / height ≈ 9 : 16). */
const DESIGN_ASPECT = 9 / 16;

export function computeLayout(width: number, height: number): Layout {
  // On landscape / tablet screens, constrain content to a portrait column.
  const columnWidth = Math.min(width, height * DESIGN_ASPECT);
  const unit = columnWidth / 100;

  const ringRadius = Math.min(columnWidth * 0.32, height * 0.18);
  const ringThickness = ringRadius * 0.16;
  const ringY = height * 0.53;
  const ringTop = ringY - ringRadius - ringThickness * 1.3;

  return {
    width,
    height,
    unit,
    centerX: width / 2,
    margin: unit * 3,

    titleY: height * 0.15,
    titleSize: Math.round(unit * 11),

    scoreY: height * 0.08,
    scoreSize: Math.round(unit * 13),
    livesY: height * 0.14,
    lifeRadius: unit * 1.8,
    lifeSpacing: unit * 8,
    heartWidth: unit * 1.8 * 2.6,
    feedbackY: ringTop - unit * 13,
    feedbackSize: Math.round(unit * 7.5),
    feedbackTopY: height * 0.14 + unit * 4,

    soundX: width - unit * 7.5,
    soundY: height * 0.08,
    soundSize: unit * 7,

    ringY,
    ringRadius,
    ringThickness,
    ballRadius: ringRadius * 0.22,
    indicatorY: ringTop - unit * 1.5,
    indicatorSize: unit * 3,

    counterY: height * 0.8,
    counterSize: Math.round(unit * 6),
    instructionY: height * 0.885,
    instructionSize: Math.round(unit * 4.6),

    buttonY: height * 0.875,
    buttonWidth: unit * 56,
    buttonHeight: unit * 15,
    buttonTextSize: Math.round(unit * 6.5),
    overlayTitleY: height * 0.25,
    overlayScoreY: height * 0.41,
    overlayDetailY: height * 0.5,
    overlayButtonY: height * 0.65,

    versionSize: Math.round(unit * 3.4),
  };
}
