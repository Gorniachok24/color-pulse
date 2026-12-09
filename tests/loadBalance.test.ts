import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../src/core/config';
import { configUrl, loadBalance, type FetchLike } from '../src/config/loadBalance';

import { BUNDLED_CLASSIC } from '../src/core/balance';

/** In-test fixtures (independent of the shipped, editable JSON files). */
const FIXTURES: Record<string, object> = {
  classic: { ...BUNDLED_CLASSIC, configId: 'classic-v1' },
  relax: {
    ...BUNDLED_CLASSIC,
    configId: 'relax-v1',
    profile: 'relax',
    balance: { ...BUNDLED_CLASSIC.balance, startLives: 5, startSpeedDegPerSec: 45, speedStepDegPerSec: 2, maxSpeedDegPerSec: 120 },
  },
  hardcore: {
    ...BUNDLED_CLASSIC,
    configId: 'hardcore-v1',
    profile: 'hardcore',
    balance: { ...BUNDLED_CLASSIC.balance, startLives: 2, startSpeedDegPerSec: 120, speedStepDegPerSec: 10, maxSpeedDegPerSec: 320 },
  },
};
const file = (id: string): string => JSON.stringify(FIXTURES[id]);

/** fetch fake serving public/config, with optional overrides per profile. */
function server(overrides: Record<string, { status?: number; body?: string; hang?: boolean; throws?: boolean }> = {}) {
  const calls: { url: string; cache: string }[] = [];
  const fetchFn: FetchLike = (url, init) => {
    calls.push({ url, cache: init.cache });
    const id = /config\/(\w+)\.json/.exec(url)?.[1] ?? '';
    const o = overrides[id] ?? {};
    if (o.throws) return Promise.reject(new TypeError('Failed to fetch'));
    if (o.hang) {
      return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    }
    const status = o.status ?? 200;
    return Promise.resolve({ ok: status < 400, status, text: async () => o.body ?? file(id) });
  };
  return { fetchFn, calls };
}

const load = (profileParam: string | null, fetchFn: FetchLike, timeoutMs?: number) =>
  loadBalance({ profileParam, baseUrl: './', fetchFn, timeoutMs, cacheBust: 't1' });

afterEach(() => vi.useRealTimers());

describe('loadBalance', () => {
  it('loads Classic by default from a base-relative, cache-busted URL', async () => {
    const s = server();
    const r = await load(null, s.fetchFn);
    expect(s.calls).toEqual([{ url: './config/classic.json?v=t1', cache: 'no-store' }]);
    expect(r.config).toEqual(DEFAULT_CONFIG);
    expect(r.diagnostics).toMatchObject({
      profile: 'classic',
      source: 'remote',
      status: 'loaded',
      configId: 'classic-v1',
      schemaVersion: 1,
      fallbackReason: null,
    });
  });

  it.each([
    ['relax', 5, 45, 2, 120],
    ['hardcore', 2, 120, 10, 320],
  ])('loads %s', async (id, lives, start, step, max) => {
    const r = await load(id, server().fetchFn);
    expect(r.diagnostics.source).toBe('remote');
    expect(r.diagnostics.profile).toBe(id);
    expect(r.config).toMatchObject({
      startLives: lives,
      startSpeedDegPerSec: start,
      speedStepDegPerSec: step,
      maxSpeedDegPerSec: max,
      scoreHit: 10,
      scorePerfect: 20,
      inputLockMs: 180,
    });
    expect(Object.isFrozen(r.config)).toBe(true);
  });

  it('resolves unknown profiles to Classic and never builds a URL from the query', async () => {
    const s = server();
    const r = await load('https://evil.example/x', s.fetchFn);
    expect(s.calls[0]!.url).toBe('./config/classic.json?v=t1');
    expect(r.diagnostics).toMatchObject({ profile: 'classic', source: 'remote', unknownProfile: 'https://evil.example/x' });
  });

  const bundled = (r: Awaited<ReturnType<typeof load>>) => {
    expect(r.config).toEqual(DEFAULT_CONFIG);
    expect(r.diagnostics.source).toBe('bundled');
    expect(r.diagnostics.status).toBe('fallback');
    expect(r.diagnostics.profile).toBe('classic');
    expect(r.diagnostics.configId).toBe('classic-bundled');
    return r.diagnostics.fallbackReason;
  };

  it('falls back on HTTP errors (missing file)', async () => {
    expect(bundled(await load('relax', server({ relax: { status: 404 } }).fetchFn))).toBe('network: HTTP 404');
  });

  it('falls back on network failure', async () => {
    expect(bundled(await load('relax', server({ relax: { throws: true } }).fetchFn))).toMatch(/network: Failed to fetch/);
  });

  it('falls back on malformed JSON and empty bodies', async () => {
    expect(bundled(await load('relax', server({ relax: { body: '{"schemaVersion": 1,' } }).fetchFn))).toBe(
      'malformed JSON',
    );
    expect(bundled(await load('relax', server({ relax: { body: '' } }).fetchFn))).toBe('malformed JSON');
  });

  it('falls back as a whole on invalid values (no partial merge)', async () => {
    const bad = JSON.parse(file('relax'));
    bad.balance.startLives = 9;
    const r = await load('relax', server({ relax: { body: JSON.stringify(bad) } }).fetchFn);
    expect(bundled(r)).toMatch(/invalid: balance.startLives=9 outside/);
    expect(r.config.startSpeedDegPerSec).toBe(80); // not relax's 45
  });

  it('falls back on an unsupported schema version', async () => {
    const bad = JSON.parse(file('hardcore'));
    bad.schemaVersion = 2;
    expect(bundled(await load('hardcore', server({ hardcore: { body: JSON.stringify(bad) } }).fetchFn))).toMatch(
      /unsupported schemaVersion 2/,
    );
  });

  it('falls back when a file claims a different profile', async () => {
    expect(bundled(await load('relax', server({ relax: { body: file('hardcore') } }).fetchFn))).toMatch(
      /file profile "hardcore"/,
    );
  });

  it('falls back after the timeout and aborts the request', async () => {
    vi.useFakeTimers();
    const p = load('relax', server({ relax: { hang: true } }).fetchFn, 2000);
    await vi.advanceTimersByTimeAsync(1999);
    let settled = false;
    void p.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(bundled(await p)).toBe('timeout after 2000 ms');
  });

  it('builds GitHub Pages friendly URLs from the Vite base', () => {
    expect(configUrl('./', 'relax')).toBe('./config/relax.json');
    expect(configUrl('/color-pulse/', 'hardcore', 'a b')).toBe('/color-pulse/config/hardcore.json?v=a%20b');
    expect(configUrl('/color-pulse', 'classic')).toBe('/color-pulse/config/classic.json');
  });
});
