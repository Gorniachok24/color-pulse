/**
 * Portrait layout for the smoke-test scene, in game (backing-store) pixels.
 * Pure function so it can be unit-tested and reused by future scenes.
 */
export interface Layout {
  readonly width: number;
  readonly height: number;
  /** Base unit: 1% of the usable portrait column width. */
  readonly unit: number;
  readonly centerX: number;
  readonly titleY: number;
  readonly titleSize: number;
  readonly ringY: number;
  readonly ringRadius: number;
  readonly ringThickness: number;
  readonly ballRadius: number;
  readonly counterY: number;
  readonly counterSize: number;
  readonly instructionY: number;
  readonly instructionSize: number;
  readonly versionSize: number;
  readonly margin: number;
}

/** Narrowest portrait aspect we design for (width / height ≈ 9 : 16). */
const DESIGN_ASPECT = 9 / 16;

export function computeLayout(width: number, height: number): Layout {
  // On landscape / tablet screens, constrain content to a portrait column.
  const columnWidth = Math.min(width, height * DESIGN_ASPECT);
  const unit = columnWidth / 100;

  const ringRadius = Math.min(columnWidth * 0.34, height * 0.2);
  const ringThickness = ringRadius * 0.16;

  return {
    width,
    height,
    unit,
    centerX: width / 2,
    titleY: height * 0.14,
    titleSize: Math.round(unit * 11),
    ringY: height * 0.48,
    ringRadius,
    ringThickness,
    ballRadius: ringRadius * 0.22,
    counterY: height * 0.74,
    counterSize: Math.round(unit * 6),
    instructionY: height * 0.84,
    instructionSize: Math.round(unit * 5),
    versionSize: Math.round(unit * 3.4),
    margin: unit * 3,
  };
}
