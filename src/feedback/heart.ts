/**
 * Procedural heart outline (pure, no Phaser). Classic parametric heart:
 *   x = 16 sin³t,  y = −(13 cos t − 5 cos 2t − 2 cos 3t − cos 4t)
 * normalised so the bounding box is `width` wide and centred on (0, 0),
 * with screen coordinates (y grows downward, tip at the bottom).
 */
export interface Point {
  readonly x: number;
  readonly y: number;
}

const RAW_COUNT = 256;
const raw: Point[] = Array.from({ length: RAW_COUNT }, (_, i) => {
  const t = (i / RAW_COUNT) * Math.PI * 2;
  return {
    x: 16 * Math.sin(t) ** 3,
    y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
  };
});
const minY = Math.min(...raw.map((p) => p.y));
const maxY = Math.max(...raw.map((p) => p.y));
const RAW_W = 32;
/** Height / width of the shape. */
export const HEART_ASPECT = (maxY - minY) / RAW_W;

/** Polygon of `segments` points for a heart `width` wide, centred at the origin. */
export function heartPoints(width: number, segments = 48): Point[] {
  const k = width / RAW_W;
  const midY = (minY + maxY) / 2;
  return Array.from({ length: segments }, (_, i) => {
    const t = (i / segments) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    return { x: x * k, y: (y - midY) * k };
  });
}
