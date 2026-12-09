/**
 * Loads the selected balance profile JSON once, before gameplay starts.
 *
 * - Profile comes from an allowlist (`?profile=`); the URL is always
 *   `<base>config/<profile>.json` — never a URL taken from the query string.
 * - Bounded by a timeout (default 2 s) and never throws: any failure falls
 *   back to the bundled Classic config, with the reason recorded.
 * - fetch and the clock are injectable so every path is unit-tested.
 */
import {
  BUNDLED_CLASSIC,
  resolveProfileId,
  toGameConfig,
  validateBalanceFile,
  type ProfileId,
} from '../core/balance';
import type { GameConfig } from '../core/config';

export type FetchLike = (url: string, init: { cache: 'no-store'; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

export interface BalanceDiagnostics {
  /** Profile actually in effect. */
  readonly profile: ProfileId;
  /** Profile asked for in the URL (after allowlisting). */
  readonly requested: ProfileId;
  /** Raw ?profile= value if it was not on the allowlist. */
  readonly unknownProfile: string | null;
  readonly source: 'remote' | 'bundled';
  readonly status: 'loaded' | 'fallback';
  readonly configId: string;
  readonly schemaVersion: number;
  readonly url: string;
  readonly fallbackReason: string | null;
  readonly loadMs: number;
}

export interface LoadedBalance {
  readonly config: GameConfig;
  readonly diagnostics: BalanceDiagnostics;
}

export interface LoadOptions {
  /** Raw value of the `profile` query parameter (or null). */
  readonly profileParam: string | null;
  /** Base URL of the app, e.g. import.meta.env.BASE_URL ('./'). */
  readonly baseUrl: string;
  readonly fetchFn: FetchLike;
  readonly timeoutMs?: number;
  readonly now?: () => number;
  /** Cache-busting token appended as ?v= (default: current time). */
  readonly cacheBust?: string;
}

export const DEFAULT_LOAD_TIMEOUT_MS = 2000;

export function configUrl(baseUrl: string, profile: ProfileId, cacheBust?: string): string {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${base}config/${profile}.json${cacheBust ? `?v=${encodeURIComponent(cacheBust)}` : ''}`;
}

class Timeout extends Error {}

export async function loadBalance(opts: LoadOptions): Promise<LoadedBalance> {
  const now = opts.now ?? (() => Date.now());
  const t0 = now();
  const { id: requested, unknown } = resolveProfileId(opts.profileParam);
  const url = configUrl(opts.baseUrl, requested, opts.cacheBust ?? String(Date.now()));
  const timeoutMs = opts.timeoutMs ?? DEFAULT_LOAD_TIMEOUT_MS;

  const fallback = (reason: string): LoadedBalance => ({
    config: toGameConfig(BUNDLED_CLASSIC.balance),
    diagnostics: {
      profile: 'classic',
      requested,
      unknownProfile: unknown,
      source: 'bundled',
      status: 'fallback',
      configId: BUNDLED_CLASSIC.configId,
      schemaVersion: BUNDLED_CLASSIC.schemaVersion,
      url,
      fallbackReason: reason,
      loadMs: Math.round(now() - t0),
    },
  });

  const abort = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      abort?.abort();
      reject(new Timeout(`timeout after ${timeoutMs} ms`));
    }, timeoutMs);
  });

  try {
    const body = await Promise.race([
      (async () => {
        const res = await opts.fetchFn(url, { cache: 'no-store', signal: abort?.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })(),
      timeout,
    ]);
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      return fallback('malformed JSON');
    }
    const v = validateBalanceFile(json);
    if (!v.ok) return fallback(`invalid: ${v.errors.slice(0, 3).join('; ')}`);
    if (v.value.profile !== requested) {
      return fallback(`file profile "${v.value.profile}" ≠ requested "${requested}"`);
    }
    let config: GameConfig;
    try {
      config = toGameConfig(v.value.balance);
    } catch (e) {
      return fallback(`rejected by game rules: ${e instanceof Error ? e.message : String(e)}`);
    }
    return {
      config,
      diagnostics: {
        profile: requested,
        requested,
        unknownProfile: unknown,
        source: 'remote',
        status: 'loaded',
        configId: v.value.configId,
        schemaVersion: v.value.schemaVersion,
        url,
        fallbackReason: null,
        loadMs: Math.round(now() - t0),
      },
    };
  } catch (e) {
    const msg = e instanceof Timeout ? e.message : `network: ${e instanceof Error ? e.message : String(e)}`;
    return fallback(msg);
  } finally {
    clearTimeout(timer);
  }
}
