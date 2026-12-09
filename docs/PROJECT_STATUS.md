# Project status

> **Read this first.** Last updated by CP-005 (automated playtesting, in review).
> Update after every accepted milestone (see [METHODOLOGY.md § Maintenance](METHODOLOGY.md#documentation-maintenance-protocol)).

| | |
|---|---|
| Repository | https://github.com/Gorniachok24/color-pulse |
| Production | https://gorniachok24.github.io/color-pulse/ (GitHub Pages, deployed from `main`) |
| Accepted release | **v0.3.0 — Remote Config & Balance**, tag `v0.3.0` → `6553102` (merge of PR #6) |
| Game version | `0.4.0` candidate on the CP-005 branch (`package.json`, shown bottom-right in game); `main` = `0.3.0` until merge |
| Current step | **CP-005 — Automated Playtesting (M5, v0.4.0)**: in review, *not accepted* |
| Next milestone | **M6 — Prototype Release (v1.0.0)**: not started |
| Additional infrastructure spend | $0 reported ([COST_LOG.md](COST_LOG.md)) |

## What exists (verified in repository at `6553102`)

- Playable single-tap arcade game: READY → PLAYING → GAME OVER → PLAY AGAIN.
- Classic balance (3 lives, 80→240 °/s, +5 °/s, HIT 10 / PERFECT 20, ±10° / ±40°, 180 ms lock)
  — [GDD.md](GDD.md).
- Game feel: idle/tap animation, sector pulses, particles, floating text, miss vignette/shake,
  heart lives with break animation, staged Game Over with confetti, procedural Web Audio with
  toggle, reduced-motion support — [GDD.md § 3a](GDD.md#3a-game-feel--v020-cp-003).
- Remote JSON balance profiles `classic` (default), `relax`, `hardcore` (experimental) with
  strict validation and bundled-Classic fallback — [CONFIG.md](CONFIG.md).
- `?debug` diagnostics (config + audio) — [TECH.md](TECH.md).
- 139 unit tests (Vitest); CI on PRs; Pages deploy on `main` — [TECH.md](TECH.md#build--deployment).
- CP-005 (in review): deterministic synthetic playtesting `npm run simulate`, 162 unit tests —
  [SIMULATION.md](SIMULATION.md).

## Milestones

| Milestone | Tasks | PRs | Release | Status |
|---|---|---|---|---|
| M0 Project setup | — | — | — | done (initial commit `a4f23c8`) |
| M1 Technical foundation | CP-001 | #1 | v0.0.1 | accepted |
| M2 First playable | CP-002 | #2 | v0.1.0 | accepted |
| M3 Game feel & juice | CP-003, CP-003A | #3, #4 | v0.2.0 | accepted |
| M4 Remote config & balance | CP-004, CP-004A | #5, #6 | v0.3.0 | accepted |
| Checkpoint | CP-DOC-001 | #7 | none | accepted |
| M5 Automated playtesting | CP-005 | (open PR) | v0.4.0 (candidate) | in review |
| M6 Prototype release | TBD | — | v1.0.0 (planned) | not started |

Details: [ROADMAP.md](ROADMAP.md). Playtests: [PLAYTESTS.md](PLAYTESTS.md). Decisions: [DECISIONS.md](DECISIONS.md).

## Open issues and limitations

Verified facts unless marked *suspected*.

1. **Flaky browser smoke test.** CP-004A: the CP-003 smoke suite passed 3 of 5 runs; the two
   failures shifted intended HIT/PERFECT outcomes. *Suspected* cause: headless input timing
   Unit tests passed and scoring code was unchanged. CP-005 investigation (10 min, incomplete):
   CDP latency ≈ 1–3 ms ruled out as the main cause; failures reproduce only at low frame rate
   (DPR 3: 6/10 twice; DPR 1: 10/10). Root cause *not proven* — see
   [SIMULATION.md § Browser smoke](SIMULATION.md#browser-smoke-investigation-cp-004a-flakiness).
2. **Real-device testing** is limited to one Product Owner iPhone (Safari). No Android, iPad or
   other-browser playtests.
3. **iOS audio** confirmed audible (PT-003), but interruption recovery, silent-switch behaviour
   and the `?debug` audio panel were not independently verified on device.
4. **Relax and Hardcore** profiles are experimental, not validated balance ([PT-004](PLAYTESTS.md#pt-004--remote-config-v030)).
5. No background music (decision D-P10). No analytics, no commercial validation.
6. **Config-only publishing** still runs the full build/deploy workflow. Locally verified: a
   config-only change yields a byte-identical JS bundle, and replacing JSON in a built `dist/`
   changes the game. A live edit + rollback through GitHub Pages has **not** been verified;
   CDN cache propagation delay (up to ~10 min) is possible.
7. Accepted trade-off: the 2.4× heart swell briefly overlaps the neighbouring heart and score
   digits ([PT-005](PLAYTESTS.md#pt-005--cp-004a)).
8. Synthetic player models (CP-005) are uncalibrated; simulation results are not human evidence.
9. No reliable historical AI token accounting or elapsed-time measurement ([COST_LOG.md](COST_LOG.md)).
10. Design open questions: [GDD.md § 5](GDD.md#5-open-questions-for-design).
