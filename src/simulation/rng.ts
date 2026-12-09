/**
 * Deterministic pseudo-random numbers for the simulation layer.
 *
 * Generator: mulberry32 (32-bit state, period 2^32), output in [0, 1).
 * Seed derivation: `deriveSeed(parent, label) = fmix32(parent ^ fmix32(label + 0x9E3779B9))`,
 * where fmix32 is the MurmurHash3 32-bit finaliser. Labels are small integers
 * (session index, stream id), so every (base seed, session, stream) triple maps
 * to its own well-mixed 32-bit seed. No Math.random, no wall clock.
 */
import type { Rng } from '../core/session';

/** MurmurHash3 fmix32 finaliser. */
export function fmix32(x: number): number {
  let h = x >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export function deriveSeed(parent: number, label: number): number {
  return fmix32((parent >>> 0) ^ fmix32((label + 0x9e3779b9) >>> 0));
}

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stream ids: the game's target picks and the player's decisions never share a generator. */
export const STREAM_GAME = 1;
export const STREAM_PLAYER = 2;

export interface SessionStreams {
  readonly seed: number;
  readonly game: Rng;
  readonly player: Rng;
}

/** Session i uses the same seed for every profile × model, so cells compare like for like. */
export function sessionSeed(baseSeed: number, sessionIndex: number): number {
  return deriveSeed(baseSeed, sessionIndex);
}

export function sessionStreams(baseSeed: number, sessionIndex: number): SessionStreams {
  const seed = sessionSeed(baseSeed, sessionIndex);
  return {
    seed,
    game: mulberry32(deriveSeed(seed, STREAM_GAME)),
    player: mulberry32(deriveSeed(seed, STREAM_PLAYER)),
  };
}

/** Standard normal via Box–Muller (one draw consumes two uniforms; no caching, so order is explicit). */
export function normal(rng: Rng): number {
  const u1 = 1 - rng(); // (0, 1] → log is finite
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}
