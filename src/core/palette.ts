/** Neon minimalist palette. Pure data — no Phaser dependency. */
export const BACKGROUND = 0x0b1026;
export const BACKGROUND_CSS = '#0b1026';

export const TEXT_PRIMARY = '#f4f6ff';
export const TEXT_MUTED = '#7c86b8';

/** Feedback colours. */
export const MISS_RED = 0xff3b3b;
/** Lives HUD: saturated heart red and the dark "lost heart" silhouette. */
export const HEART_RED = 0xff2346;
export const HEART_LOST = 0x1b2042;
export const HEART_LOST_EDGE = 0x3a4270;
export const PERFECT_WHITE = 0xffffff;

export interface TargetColor {
  readonly name: 'mint' | 'pink' | 'yellow' | 'violet';
  readonly value: number;
}

/** Ring sector colours, clockwise starting from sector 0 (index = colour id). */
export const TARGET_COLORS: readonly TargetColor[] = [
  { name: 'mint', value: 0x2dffc0 },
  { name: 'pink', value: 0xff4fb8 },
  { name: 'yellow', value: 0xffe23b },
  { name: 'violet', value: 0xa070ff },
];

/** Colour values only, indexed by sector / colour id. */
export const SECTOR_COLORS: readonly number[] = TARGET_COLORS.map((c) => c.value);

export function toCssHex(color: number): string {
  return `#${(color & 0xffffff).toString(16).padStart(6, '0')}`;
}
