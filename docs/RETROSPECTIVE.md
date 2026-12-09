# Retrospective — COLOR PULSE prototype (M0–M6)

Written at CP-006, finalized at CP-006A after acceptance (v1.0.0, tag → `f9313cc`). **The prototype is closed.** Facts are verified in the repository or in Product Owner
reports; anything else is marked as a hypothesis. No savings, costs or durations are invented
([COST_LOG.md](COST_LOG.md)).

## What was achieved (verified)
- A complete, deployed single-tap mobile browser game: READY → PLAYING → GAME OVER → PLAY AGAIN,
  PERFECT/HIT/MISS judged at the input timestamp, speed ramp, hearts, strong procedural VFX and
  Web Audio, reduced motion — playtested and accepted on a real iPhone by the PO (PT-001…PT-005).
- Data-driven balance: three validated JSON profiles loaded at runtime with whole-config fallback.
- Deterministic synthetic playtesting: 9,000 sessions in ~2.6 s, byte-identical reruns
  (report SHA-256 `3b883c79…`, unchanged from CP-005 to CP-006).
- Quality gates: 163 unit tests, CI on every PR, automatic Pages deploy; releases v0.0.1–v1.0.0
  tagged by the PO; 9 merged PRs through M6.
- Final acceptance: PO iPhone Safari check 9/9, no remarks (PT-006, on v0.4.0; v1.0.0 has no
  game code changes); independent review passed.
- Zero additional infrastructure spend reported; one runtime dependency (Phaser).
- Project memory in the repository (AGENTS/HANDOFF/STATUS/DECISIONS/PLAYTESTS) — the project
  survived several agent context resets without loss.

## Reusable components (candidates for a Game Starter Kit — not yet extracted)
| Component | Where | Reuse notes |
|---|---|---|
| Pure session core with injectable time and RNG | `src/core/session.ts`, `shot.ts` | Pattern reusable; rules are game-specific |
| Mobile shell: DPR sizing, safe areas, gesture guards, portrait layout | `src/main.ts`, `style.css`, `core/viewport.ts`, `core/layout.ts` | Directly reusable |
| JSON balance: strict validator, profile allowlist, timeout loader with fallback, debug diagnostics | `core/balance.ts`, `config/loadBalance.ts` | Reusable with a new field list |
| Feedback config + shared particle budget + reduced motion | `feedback/`, `fx/FeedbackFx.ts` | Reusable with tuning |
| iOS-safe procedural Web Audio with unlock and diagnostics | `audio/` | Directly reusable |
| Deterministic simulator (seeded streams, virtual clock, metrics, invariants) | `src/simulation/` | Harness reusable; player models are game-specific |
| CI + GitHub Pages workflows, config validation step | `.github/workflows/` | Directly reusable |
| Documentation set and handoff prompt | `AGENTS.md`, `docs/` | Template |

## Production process — what worked
- Spec (ChatGPT) → implementation (Claude Code) → independent review → PO real-device playtest
  gave short loops with clear acceptance; every milestone was accepted.
- Real-device playtests caught what emulation could not: inaudible iOS audio (CP-003 → CP-003A)
  and weak life-loss feedback (CP-004 → CP-004A).
- Tuning over coding: CP-004A was configuration plus one line.
- Strict scope lock and timeboxes kept milestones small; review corrections were small
  (CP-DOC-001: one adjustment; CP-005: one correction round).

## What did not work / friction (verified)
- Environment permissions: first push blocked (403) until repo access was granted; tag push is
  not possible from the agent environment (PO creates tags); the live site was unreachable until
  a network allowance was approved during CP-006.
- Headless browser smoke tests are timing-flaky at low frame rates (CP-004A 3/5; CP-005: DPR 3
  6/10); root cause not proven, scripts are not versioned.
- Chromium emulation gave false confidence for iOS audio (CP-003).

## Efficiency — what is and is not known
- Iterations per milestone are known (above). Token usage, subscription consumption and elapsed
  effort were **not measured**; the only timings are container-clock readings and simulator
  runtimes. No monetary savings from model routing, agent specialization or reuse are shown.

## Limitations at v1.0.0
See [PROJECT_STATUS.md § Open issues](PROJECT_STATUS.md#open-issues-and-limitations): single
PO device, unverified iOS audio edge cases, experimental Relax/Hardcore, no music, no analytics,
no commercial validation, flaky headless timing checks, uncalibrated synthetic players.

## Unconfirmed hypotheses (do not cite as results)
- The extracted Starter Kit would make the next prototype cheaper or faster.
- Prototype Complexity Score (7/40 for Color Pulse) predicts effort or token use.
- Model routing or parallel agents reduce cost.
- Synthetic player models approximate real players (Classic × intermediate ≈ 51 s median vs.
  one PO session of ~50 s is a coincidence of magnitude, not calibration).
- Color Pulse has product or commercial potential — no player, retention or monetization data.

## After closure — options only (each needs a separate PO decision)
Human playtests beyond the PO; a Go/No-Go decision per [METHODOLOGY.md](METHODOLOGY.md);
if Go, extract the Starter Kit; optionally expose shot timing in `?debug` to settle smoke flakiness.
