import { DEFAULT_CONFIG, type GameConfig } from '../src/core/config';

/** Ring angle that puts `offsetDeg` from sector `index`'s centre under the shooter. */
export function angleFor(index: number, offsetDeg = 0, config: GameConfig = DEFAULT_CONFIG): number {
  const slot = config.ring.sectorArc + config.ring.gapArc;
  return -(index * slot + slot / 2 + offsetDeg);
}

/** Deterministic RNG that replays the given values in a loop. */
export function seqRng(...values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length]!;
}
