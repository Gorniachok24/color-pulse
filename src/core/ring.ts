/**
 * Ring geometry — pure logic, no rendering.
 *
 * Angle convention (degrees): 0° points straight UP (the fixed shooting
 * direction) and angles grow CLOCKWISE, as seen on screen.
 * Ring-local angles are measured on the ring itself; world angles are
 * measured on the screen. worldAngle = localAngle + ringRotation.
 */

export interface RingConfig {
  readonly sectorCount: number;
  /** Arc of each coloured sector, in degrees. */
  readonly sectorArc: number;
  /** Empty arc between neighbouring sectors, in degrees. */
  readonly gapArc: number;
}

export interface Sector {
  readonly index: number;
  /** Ring-local start angle (inclusive), degrees. */
  readonly start: number;
  /** Ring-local end angle (exclusive), degrees. */
  readonly end: number;
  /** Ring-local centre angle, degrees. */
  readonly center: number;
}

export const DEFAULT_RING: RingConfig = {
  sectorCount: 4,
  sectorArc: 80,
  gapArc: 10,
};

/** Wraps any angle into [0, 360). */
export function normalizeDeg(angle: number): number {
  const a = angle % 360;
  // `+ 0` turns -0 into 0 so results compare cleanly.
  return a < 0 ? a + 360 : a + 0;
}

export function validateRing(config: RingConfig): void {
  const { sectorCount, sectorArc, gapArc } = config;
  if (!Number.isInteger(sectorCount) || sectorCount < 1) {
    throw new Error(`sectorCount must be a positive integer, got ${sectorCount}`);
  }
  if (sectorArc <= 0 || gapArc < 0) {
    throw new Error('sectorArc must be > 0 and gapArc must be >= 0');
  }
  const total = sectorCount * (sectorArc + gapArc);
  if (Math.abs(total - 360) > 1e-9) {
    throw new Error(`Ring must cover exactly 360°, got ${total}°`);
  }
}

/**
 * Builds sectors in ring-local space. Each sector is centred in its slot,
 * so half a gap sits on either side: sector 0 spans [gap/2, gap/2 + arc).
 */
export function buildSectors(config: RingConfig = DEFAULT_RING): Sector[] {
  validateRing(config);
  const slot = config.sectorArc + config.gapArc;
  return Array.from({ length: config.sectorCount }, (_, index) => {
    const start = index * slot + config.gapArc / 2;
    const end = start + config.sectorArc;
    return { index, start, end, center: start + config.sectorArc / 2 };
  });
}

/** Returns the sector index under a ring-local angle, or null for a gap. */
export function sectorAtLocalAngle(
  localAngle: number,
  config: RingConfig = DEFAULT_RING,
): number | null {
  const a = normalizeDeg(localAngle);
  for (const s of buildSectors(config)) {
    if (a >= s.start && a < s.end) return s.index;
  }
  return null;
}

/**
 * Returns the sector index currently located at a screen (world) angle for
 * a given ring rotation, or null if a gap is there.
 * Example: sectorAtWorldAngle(0, rotation) → what is aligned with "up".
 */
export function sectorAtWorldAngle(
  worldAngle: number,
  ringRotation: number,
  config: RingConfig = DEFAULT_RING,
): number | null {
  return sectorAtLocalAngle(worldAngle - ringRotation, config);
}

/** Converts our "0° = up, clockwise" degrees into Phaser screen radians (0 = +x). */
export function toScreenRadians(angleDeg: number): number {
  return ((angleDeg - 90) * Math.PI) / 180;
}
