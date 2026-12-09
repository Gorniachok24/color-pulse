/**
 * Validates the published balance files (public/config/*.json).
 * Runs in CI before every deploy (`npm run validate:config`, also part of
 * `npm test`). It checks VALIDITY only — schema, types, safe ranges,
 * cross-field rules, file name = profile — never specific values, so a
 * Product Owner balance change inside the safe ranges passes.
 */
import { describe, expect, it } from 'vitest';
import { PROFILE_IDS, toGameConfig, validateBalanceFile } from '../src/core/balance';

const RAW = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../public/config/*.json', { eager: true, query: '?raw', import: 'default' }),
  ).map(([path, text]) => [path.split('/').pop()!, text]),
);

describe('public/config balance files', () => {
  it('contains exactly one file per allowlisted profile', () => {
    expect(Object.keys(RAW).sort()).toEqual(PROFILE_IDS.map((p) => `${p}.json`).sort());
  });

  it.each(PROFILE_IDS)('%s.json is valid JSON, valid balance, and names its own profile', (id) => {
    let json: unknown;
    expect(() => (json = JSON.parse(RAW[`${id}.json`]!)), 'malformed JSON').not.toThrow();
    const r = validateBalanceFile(json);
    expect(r.ok ? [] : r.errors).toEqual([]);
    if (!r.ok) return;
    expect(r.value.profile).toBe(id);
    expect(() => toGameConfig(r.value.balance)).not.toThrow();
  });
});
