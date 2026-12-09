/**
 * Backing-store sizing for crisp rendering on high-DPI (Retina) screens.
 *
 * The canvas is rendered at CSS size × devicePixelRatio and then zoomed
 * back down by 1/dpr, so one game pixel = one physical pixel.
 */
export interface CanvasSize {
  /** Backing-store width in physical pixels. */
  readonly width: number;
  /** Backing-store height in physical pixels. */
  readonly height: number;
  /** CSS zoom to apply so the canvas fits its CSS box (1 / effective dpr). */
  readonly zoom: number;
  /** Effective pixel ratio actually used. */
  readonly pixelRatio: number;
}

/** iPhones report dpr 3; higher values cost fill-rate for no visible gain. */
export const MAX_PIXEL_RATIO = 3;

export function computeCanvasSize(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio: number,
  maxPixelRatio: number = MAX_PIXEL_RATIO,
): CanvasSize {
  const dpr =
    Number.isFinite(devicePixelRatio) && devicePixelRatio > 0
      ? Math.min(devicePixelRatio, maxPixelRatio)
      : 1;
  const w = Math.max(1, Math.floor(cssWidth));
  const h = Math.max(1, Math.floor(cssHeight));
  return {
    width: Math.round(w * dpr),
    height: Math.round(h * dpr),
    zoom: 1 / dpr,
    pixelRatio: dpr,
  };
}
