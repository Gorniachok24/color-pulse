# Roadmap

Status values: **accepted** (Product Owner accepted, tagged), **in review**, **planned**
(scope proposed, not approved), **not started**. Implementation detail lives in Git history
and PR descriptions; this file keeps only scope and outcome.

## Done

### M0 — Project setup
Cloud development environment (Claude Code on the web), GitHub repository, initial workflow.
No local Mac toolchain required. Evidence: initial commit `a4f23c8`.

### M1 — Technical foundation · CP-001 · PR #1 · v0.0.1 · accepted
Phaser 3 + TypeScript + Vite, portrait mobile shell with safe areas, smoke-test scene,
Vitest, CI, GitHub Pages deploy. **13 unit tests** (verified at `905a526`).
Real iPhone Safari deployment confirmed by the Product Owner.

### M2 — First playable · CP-002 · PR #2 · v0.1.0 · accepted
Core loop, PERFECT/HIT/MISS at input timestamp, score, combo, 3 lives, speed ramp, input
lock, Game Over, restart. **70 unit tests** (verified at `d6a9488`). Playtest: [PT-001](PLAYTESTS.md#pt-001--first-playable-v010).

### M3 — Game feel & juice · v0.2.0 · accepted
- **CP-003 · PR #3** — idle/tap animation, sector pulses, particles, floating text, miss
  vignette/shake, staged Game Over + confetti, Web Audio, sound toggle, reduced motion.
  **97 unit tests** (verified at `0e7de69`). Playtest: [PT-002](PLAYTESTS.md#pt-002--game-feel-v020).
- **CP-003A · PR #4** — heart lives HUD with break animation, iOS audio unlock fix, `?debug`
  audio diagnostics. **107 unit tests** (verified at `d52731d` = tag `v0.2.0`).
  Playtest: [PT-003](PLAYTESTS.md#pt-003--cp-003a).

### M4 — Remote config & balance · v0.3.0 · accepted
- **CP-004 · PR #5** — JSON balance profiles (classic/relax/hardcore), strict validation,
  bundled fallback, `?debug` config diagnostics, CI `validate:config`, [CONFIG.md](CONFIG.md).
  **139 unit tests** (verified at `654815e`). Playtest: [PT-004](PLAYTESTS.md#pt-004--remote-config-v030).
- **CP-004A · PR #6** — stronger life-loss feedback via `FEEDBACK.lifeLoss` tuning.
  139 unit tests (verified at `6553102` = tag `v0.3.0`). Playtest: [PT-005](PLAYTESTS.md#pt-005--cp-004a).

### CP-DOC-001 — Project knowledge checkpoint · PR #7 · accepted
Documentation-only consolidation and context transfer (no release tag).

### M5 — Automated playtesting · CP-005 · PR #8 · v0.4.0 · accepted
Deterministic simulator on `src/core` (seeded streams, virtual clock, four player models,
9,000-session profile comparison, metrics, replay) and a timeboxed smoke-flakiness
investigation — [SIMULATION.md](SIMULATION.md). One review-correction round.
Limit: synthetic simulation does **not** validate fun, retention or commercial demand.

### M6 — Prototype release · CP-006 · PR #9 · v1.0.0 · accepted
Final verification (checks, 9,000-session baseline hash, live-site smoke test of all
profiles), [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md), [RETROSPECTIVE.md](RETROSPECTIVE.md),
version 1.0.0. PO device acceptance: [PT-006](PLAYTESTS.md#pt-006--final-acceptance-m6--cp-006).

## Status: prototype closed
Development of the COLOR PULSE prototype is complete (CP-006A closure). No milestone is
planned. Any further product initiative requires a separate Product Owner decision. Options: human playtests beyond the PO, Go/No-Go per
[METHODOLOGY.md](METHODOLOGY.md), Starter Kit extraction — see [RETROSPECTIVE.md](RETROSPECTIVE.md).
