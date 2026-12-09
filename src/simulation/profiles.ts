/**
 * Loads balance profiles for the simulation through the production strict
 * validator. Unlike the browser loader there is NO fallback: a missing,
 * malformed, invalid or mismatched file is an error.
 */
import { PROFILE_IDS, isProfileId, toGameConfig, validateBalanceFile, type BalanceFile, type ProfileId } from '../core/balance';
import type { GameConfig } from '../core/config';

export interface LoadedProfile {
  readonly id: ProfileId;
  readonly file: BalanceFile;
  readonly config: GameConfig;
}

/** `texts` maps profile id → raw JSON text of public/config/<id>.json. */
export function loadProfile(id: string, texts: Readonly<Record<string, string | undefined>>): LoadedProfile {
  if (!isProfileId(id)) throw new Error(`unknown profile "${id}" (expected ${PROFILE_IDS.join('/')})`);
  const text = texts[id];
  if (text === undefined) throw new Error(`profile "${id}": config file missing`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    throw new Error(`profile "${id}": malformed JSON (${(e as Error).message})`);
  }
  const res = validateBalanceFile(parsed);
  if (!res.ok) throw new Error(`profile "${id}": invalid config: ${res.errors.join('; ')}`);
  if (res.value.profile !== id) throw new Error(`profile "${id}": file declares profile "${res.value.profile}"`);
  return Object.freeze({ id, file: res.value, config: toGameConfig(res.value.balance) });
}

export function loadProfiles(ids: readonly string[], texts: Readonly<Record<string, string | undefined>>): LoadedProfile[] {
  return ids.map((id) => loadProfile(id, texts));
}
