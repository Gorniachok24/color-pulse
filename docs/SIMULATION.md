# Automated playtesting (M5 · CP-005)

Deterministic synthetic playtests on the pure gameplay core. **Synthetic sessions are not
human playtests**: the player models are uncalibrated assumptions. Results do not establish
enjoyment, real skill distribution, retention, commercial potential or optimal balance.
Human playtests stay in [PLAYTESTS.md](PLAYTESTS.md).

## Reproduce

```bash
npm ci
npm run simulate                      # full default experiment: 3 profiles × 3 models × 1000 sessions, seed 42
npm run simulate -- --quick           # 50 sessions per cell
npm run simulate -- --seed 7 --sessions 200 --profile classic,hardcore --model expert,oracle
npm run simulate -- --profile classic --model beginner --replay 17   # one-session trace
```

Outputs go to `sim-results/` (git-ignored, never deployed): `report.json` and `table.md` are
deterministic; `meta.json` holds the volatile data (time, Node version, runtime, SHA-256 of the
outputs). `--out DIR` changes the directory. The simulator is **not** part of `npm test`,
CI or the Pages build: unit tests (`tests/simulation.test.ts`) run small deterministic
samples only.

## Architecture

`src/simulation/` is pure TypeScript (no Phaser, DOM, network or wall clock). Nothing in
the game imports it, so Vite never bundles it (verified: no simulation identifiers in `dist/`).
`scripts/simulate.mjs` loads it through Vite's module runner (existing dev dependency), reads
`public/config/*.json` and writes the files.

| Module | Role |
|---|---|
| `rng.ts` | mulberry32 PRNG, seed derivation, Box–Muller normal |
| `players.ts` | Player models + parameter validation (independent of balance) |
| `profiles.ts` | Loads profiles through `validateBalanceFile` / `toGameConfig`; **no fallback** — missing, malformed, invalid or mismatched (`profile` ≠ file id) files throw |
| `runner.ts` | Virtual-clock session runner (`runSession`) and scripted taps (`runScripted`) |
| `metrics.ts` | Aggregation, percentiles, speed bands, invariant checks |
| `experiment.ts` | Experiment, deterministic report, Markdown table, replay, CLI parsing |

Gameplay rules exist only in `src/core`: every shot is resolved by `GameSession.shoot(t)`;
the runner never evaluates, forces or retries outcomes.

**Determinism.** `sessionSeed = deriveSeed(baseSeed, i)`; the game stream (target picks,
injected into `GameSession`) is `mulberry32(deriveSeed(sessionSeed, 1))`, the player stream
(colour and timing errors) `mulberry32(deriveSeed(sessionSeed, 2))`;
`deriveSeed(p, l) = fmix32(p ^ fmix32(l + 0x9E3779B9))` (MurmurHash3 finaliser). Session *i*
uses the same seeds in every profile × model cell. A fresh `GameSession` per session.

**Virtual clock.** Start at t = 0; advance in 16 ms steps (never above `config.maxStepMs`)
with an exact final substep to the scheduled input time. Limits: 300 s virtual time, 1000
attempted inputs. Terminations: `gameover`, `time-limit`, `attempt-limit`; limit-terminated
sessions are **censored**, not losses. No input is scheduled beyond the time limit.

## Player models

| Model | Timing σ | Preparation | Colour error | Notes |
|---|---:|---:|---:|---|
| beginner | 250 ms | 400 ms | 10% | |
| intermediate | 120 ms | 250 ms | 3% | |
| expert | 50 ms | 180 ms | 1% | |
| oracle | 0 | 0 | 0% | diagnostic only, not a human model; not in the default experiment |

Per action (observation happens at the previous shot, or at start):
1. Observe target, ring angle and speed (`snapshot()`).
2. Aim at the target, or with probability *colour error* at a uniformly chosen other colour.
3. Predict the next centre alignment of that sector (speed is constant between shots).
4. Add a zero-mean normal timing error (sampled once).
5. If the input would precede preparation completion or input-lock expiry, aim at a later
   revolution — the error is **not** resampled.
6. Advance virtual time and `shoot`.

Models never tap into the input lock (`locked = 0` in all cells); lock boundaries and rapid
taps are tested with `runScripted` — a diagnostic runner whose results (`ScriptedResult`, extra
termination `script-end` when the taps run out) are typed apart from `SessionResult` and never
enter experiment statistics; it honours the same time and attempt limits.

## Metrics

Definitions are embedded in `report.json` (`metricDefinitions`). Rates are pooled over all
sessions of a cell. Percentiles: linear interpolation (Hyndman–Fan type 7); `null` when there
are no observations. Completed-session duration (Game Over only) is reported separately from
observed duration (censored at the limit). Time-to-first-miss and time-to-cap are conditional,
with sample counts. Pre-shot speed bands: `<80, 80–119, 120–159, 160–199, 200–239, 240+` °/s as
half-open intervals `[lo, hi)`.

Every session is checked against invariants (accepted = HIT + PERFECT + MISS; score matches
configured scoring; lives = start − misses; speed ≤ cap; best combo matches shot history;
Game Over ⇔ zero lives; no accepted shot after Game Over; finite, monotonic timestamps).
`invariantViolations` is reported per cell.

## Baseline results (seed 42, 1000 sessions per cell, simulator 1.0.0)

Measured in the CP-005 cloud container (Node 22, Linux). Two full runs produced byte-identical
`report.json` (SHA-256 `3b883c794c0e046600eeb289e49bf8c9bcf611c0ad6c3036bfe3887dbffe5e37`);
runtime 2.65 s and 2.54 s for 9,000 sessions.

| Profile | Model | Game Over | Censored | Completed duration, median s (P10–P90) | Score median (P10–P90) | Best combo median | Accuracy | PERFECT | Cap reached | Ends in 30–60 s |
|---|---|---:|---:|---|---|---:|---:|---:|---:|---:|
| classic | beginner | 100.0% | 0.0% | 26.1 (15.9–37.3) | 130 (60–220) | 6 | 77.0% | 26.4% | 0.0% | 30.7% |
| classic | intermediate | 100.0% | 0.0% | 51.1 (38.5–64.7) | 450 (300–620) | 20 | 91.3% | 40.7% | 48.4% | 79.6% |
| classic | expert | 65.6% | 34.4% | 185.0 (94.6–267.8) | 3665 (1610–4900) | 134 | 98.9% | 61.7% | 99.4% | 1.1% |
| relax | beginner | 100.0% | 0.0% | 101.5 (75.8–124.9) | 420 (270–580) | 13 | 85.4% | 37.7% | 15.8% | 2.4% |
| relax | intermediate | 55.7% | 44.3% | 227.5 (158.0–287.7) | 1990 (1130–2270) | 54 | 96.6% | 55.6% | 99.2% | 0.1% |
| relax | expert | 1.7% | 98.3% | 269.1 (215.9–287.9) | 2640 (2480–2820) | 99 | 98.9% | 91.3% | 100.0% | 0.0% |
| hardcore | beginner | 100.0% | 0.0% | 8.6 (4.6–14.7) | 40 (10–90) | 3 | 65.2% | 19.4% | 0.0% | 0.0% |
| hardcore | intermediate | 100.0% | 0.0% | 18.4 (11.6–25.0) | 190 (100–280) | 10 | 87.2% | 34.0% | 11.8% | 1.7% |
| hardcore | expert | 99.8% | 0.2% | 68.6 (31.4–136.7) | 1260 (490–2640) | 60 | 97.9% | 50.3% | 96.2% | 31.5% |

Invariant violations: 0 in all cells. Locked-input rate: 0 in all cells.

Observations (descriptive only, not balance recommendations):
- In every model, accuracy falls as pre-shot speed rises (e.g. Classic intermediate:
  96.7% at 80–119 °/s → 81.1% at 240 °/s) — the speed ramp is what ends sessions.
- The Classic × intermediate cell ends in 30–60 s in 79.6% of sessions (median 51 s, score 450).
  The single PO playtest PT-001 reported ~50 s and best score 390; this is a coincidence of
  magnitude, **not** a calibration.
- Relax and Hardcore change session length strongly in opposite directions, consistent with
  the qualitative PT-004 observations; synthetic data cannot say whether that is fun.
- Expert sessions are often censored at 300 s (Classic 34%, Relax 98%): their medians are
  biased low; read observed and completed durations together.

## Browser smoke investigation (CP-004A flakiness)

Timebox 10 min; **incomplete — root cause not proven.**

- Historical CP-003 suite: not versioned; its pattern was reconstructed: poll
  `window.__colorPulse.snapshot()` until |offset| < 3° from the target centre, then
  `page.touchscreen.tap`; expected PERFECT (window ±10°).
- Environment: CP-005 container, Playwright Chromium headless, 390×664 touch viewport, build
  served under `/color-pulse/?debug`. Inputs measured with a capture-phase `pointerdown`
  listener; frame times with `requestAnimationFrame`.
- Runs: DPR 1 — 10/10 PERFECT (frames ~17 ms). DPR 3 — two series of 10: 6/10 and 6/10 PERFECT,
  the rest HIT (frames ~50 ms, up to 100 ms). No console errors.
- Evidence: poll-to-input latency (CDP round trip) was 0.7–3.4 ms — about 0.1–0.4° at
  80–125 °/s, far too small to move a 3° aim out of a 10° window. Failures appear only at the
  low frame rate (DPR 3).
- Hypotheses not confirmed: the snapshot angle is taken at the last frame's `advanceTo`, so it is
  stale by up to one frame. A model using rAF timestamps predicted |offset| ≤ 4° at input for
  the failing runs — it does **not** explain the HITs, so the session clock is probably older
  than the rAF timestamp (Phaser loop timing) or the input timestamp falls back to
  `performance.now()`. Timestamp clamping (`maxStepMs` 100 / rewind 150 ms) may contribute at
  100 ms frames. Not measured.
- Next action (needs approval, production `?debug` change): expose the last `ShotResult`
  (`timeMs`, `offsetDeg`) and the session clock in the `?debug` hook, then repeat the DPR 3
  series. Until then, run timing-sensitive smoke checks at DPR 1; the deterministic simulator
  covers rule correctness.

## Limitations

- Player models are uncalibrated and timing errors are independent and normal; real players
  adapt, fatigue and anticipate.
- One fixed observation point per action (the previous shot); no reaction to colour changes
  mid-wait.
- The simulator does not exercise rendering, audio, input routing or device timing.
- Results depend on the shipped JSON profiles; regenerate the baseline after any balance change.
