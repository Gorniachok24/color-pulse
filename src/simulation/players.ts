/**
 * Synthetic player models. Uncalibrated assumptions, not measured human skill.
 * Parameters are independent of gameplay balance.
 */
export interface PlayerModel {
  readonly id: string;
  /** Standard deviation of the zero-mean normal timing error, ms. */
  readonly timingSigmaMs: number;
  /** Minimum time after observing a new target before the player can tap, ms. */
  readonly preparationMs: number;
  /** Probability of aiming at a wrong (uniformly chosen other) colour. */
  readonly colourErrorRate: number;
  /** Diagnostic models are not human skill models. */
  readonly diagnostic: boolean;
}

export const PLAYER_MODELS: Readonly<Record<string, PlayerModel>> = Object.freeze({
  beginner: Object.freeze({ id: 'beginner', timingSigmaMs: 250, preparationMs: 400, colourErrorRate: 0.1, diagnostic: false }),
  intermediate: Object.freeze({ id: 'intermediate', timingSigmaMs: 120, preparationMs: 250, colourErrorRate: 0.03, diagnostic: false }),
  expert: Object.freeze({ id: 'expert', timingSigmaMs: 50, preparationMs: 180, colourErrorRate: 0.01, diagnostic: false }),
  oracle: Object.freeze({ id: 'oracle', timingSigmaMs: 0, preparationMs: 0, colourErrorRate: 0, diagnostic: true }),
});

export const DEFAULT_MODEL_IDS = ['beginner', 'intermediate', 'expert'] as const;

export const PLAYER_LIMITS = Object.freeze({
  timingSigmaMs: { min: 0, max: 2000 },
  preparationMs: { min: 0, max: 5000 },
  colourErrorRate: { min: 0, max: 1 },
});

/** Throws with every problem listed; returns a frozen copy when valid. */
export function validatePlayerModel(m: PlayerModel): PlayerModel {
  const errors: string[] = [];
  if (typeof m.id !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(m.id)) errors.push('id must be 1–32 chars [a-z0-9_-]');
  for (const k of Object.keys(PLAYER_LIMITS) as (keyof typeof PLAYER_LIMITS)[]) {
    const v = m[k];
    const { min, max } = PLAYER_LIMITS[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) errors.push(`${k} must be a finite number`);
    else if (v < min || v > max) errors.push(`${k}=${v} outside ${min}…${max}`);
  }
  if (typeof m.diagnostic !== 'boolean') errors.push('diagnostic must be boolean');
  if (errors.length) throw new Error(`invalid player model "${String(m.id)}": ${errors.join('; ')}`);
  return Object.freeze({ ...m });
}

export function getPlayerModel(id: string): PlayerModel {
  const m = PLAYER_MODELS[id];
  if (!m) throw new Error(`unknown player model "${id}" (expected ${Object.keys(PLAYER_MODELS).join('/')})`);
  return validatePlayerModel(m);
}
