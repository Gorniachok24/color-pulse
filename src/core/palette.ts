/** Neon minimalist palette. Pure data — no Phaser dependency. */
export const BACKGROUND = 0x0b1026;
export const BACKGROUND_CSS = '#0b1026';

export const TEXT_PRIMARY = '#f4f6ff';
export const TEXT_MUTED = '#7c86b8';

/** Ring sector colours, clockwise starting from sector 0. */
export const SECTOR_COLORS: readonly number[] = [
  0x00f0ff, // cyan
  0xff2bd6, // magenta
  0xffe53b, // yellow
  0x39ff88, // green
];

export function toCssHex(color: number): string {
  return `#${(color & 0xffffff).toString(16).padStart(6, '0')}`;
}
