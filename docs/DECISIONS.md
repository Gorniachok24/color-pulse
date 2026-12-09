# Decision log

IDs are stable: **D-T** technical, **D-P** product, **D-X** process. Never renumber; supersede
with a new record instead. Status: **accepted** (in force), **superseded**, **proposed**.
"Evidence" cites repository facts, playtests ([PLAYTESTS.md](PLAYTESTS.md)) or Product Owner
direction. Rejected alternatives are listed where they were actually considered.

Each record: Context · Decision · Rationale · Evidence · Trade-offs · Status · Reconsider when.

## Technical

### D-T1 Browser-first mobile game
- **Context:** fastest path to a real phone without app stores or a local Mac toolchain.
- **Decision:** ship as a static web page played in mobile Safari, portrait.
- **Rationale:** zero install, instant updates, cloud-only development.
- **Evidence:** PT-001…PT-005 ran on a real iPhone via the Pages URL.
- **Trade-offs:** no store presence, no native haptics, Safari audio/gesture rules.
- **Status:** accepted. **Reconsider when:** store distribution or native APIs become a validated need.

### D-T2 Phaser 3 + TypeScript (strict) + Vite
- **Context:** need a mature 2D engine with good mobile input and a fast build.
- **Decision:** Phaser 3.90 (pinned), TS strict, Vite; Vitest for tests.
- **Rationale:** one runtime dependency, typed code, zero-config bundling.
- **Evidence:** `package.json`; ~1.24 MB JS / ~335 kB gzip, almost all Phaser.
- **Trade-offs:** bundle size dominated by Phaser.
- **Status:** accepted. **Reconsider when:** load time on target devices becomes a measured problem.

### D-T3 GitHub Pages static hosting
- **Decision:** host `dist/` on GitHub Pages under `/color-pulse/`; relative asset paths (`base: './'`).
- **Rationale:** free, integrated with the repository.
- **Evidence:** live at https://gorniachok24.github.io/color-pulse/.
- **Trade-offs:** no server logic; CDN caching (~10 min) delays updates.
- **Status:** accepted. **Reconsider when:** a backend or custom caching is required.

### D-T4 GitHub Actions CI/CD
- **Decision:** `ci.yml` on PRs/`main` (validate config, typecheck, test, build); `deploy-pages.yml` on `main`.
- **Evidence:** `.github/workflows/`.
- **Trade-offs:** config-only changes also run the full pipeline (fast, ~1–2 min).
- **Status:** accepted.

### D-T5 No paid infrastructure, minimal dependencies
- **Decision:** runtime dependency = `phaser` only; no paid services; versions pinned.
- **Evidence:** `package.json`; [COST_LOG.md](COST_LOG.md).
- **Status:** accepted. **Reconsider when:** commercial validation justifies spend (Budget Gate).

### D-T6 Pure gameplay logic separated from rendering and feedback
- **Decision:** `src/core/**` has no Phaser/DOM and is unit-tested; time and randomness are
  injected; hits are evaluated at the input timestamp. Feedback numbers live in `src/feedback/`.
- **Rationale:** deterministic tests, future simulation (M5), engine independence.
- **Evidence:** 139 tests; [TECH.md](TECH.md).
- **Status:** accepted.

### D-T7 Procedural graphics and Web Audio
- **Decision:** no image, font or audio files; Phaser Graphics/Text and Web Audio oscillators.
- **Rationale:** zero asset production cost, tiny repository, CDN-free.
- **Trade-offs:** limited visual/audio richness; iOS audio needs explicit unlock (CP-003A).
- **Status:** accepted.

### D-T8 External JSON balance configuration
- **Decision:** balance in `public/config/<profile>.json`, loaded at startup; `?profile=` allowlist.
- **Rationale:** tune balance without code changes or JS rebuild.
- **Evidence:** CP-004; locally verified identical JS bundle for config-only change.
- **Rejected:** arbitrary config URLs from query string (security); backend/admin dashboard (cost).
- **Status:** accepted.

### D-T9 Strict validation and whole-config fallback
- **Decision:** reject the whole file on any invalid field; fall back to bundled Classic; never mix.
- **Rationale:** a partially valid file can produce an untested balance.
- **Evidence:** `src/core/balance.ts`, tests; browser fallback checks (404, malformed, invalid, network, timeout).
- **Status:** accepted.

### D-T10 Stable configuration within a visit
- **Decision:** config loaded once before the game starts, frozen, reused by PLAY AGAIN; reload to update.
- **Evidence:** PT-004 (config retained after PLAY AGAIN).
- **Status:** accepted.

### D-T11 Shared particle budget and reduced motion
- **Decision:** all emitters share a cap of 150 live particles; `prefers-reduced-motion` scales
  particles, pulses, shake and flashes.
- **Status:** accepted.

### D-T12 Configuration tuning before code rewrites
- **Decision:** adjust exposed parameters first; change code only when a parameter is missing.
- **Evidence:** CP-004A was config-only except exposing `glowAlpha`.
- **Status:** accepted.

### D-T13 Deterministic synthetic playtesting on the pure core (CP-005)
- **Context:** M5 needs reproducible balance comparisons without new dependencies or services.
- **Decision:** a pure `src/simulation/` layer drives `GameSession` with seeded streams
  (mulberry32) and a virtual clock; opt-in `npm run simulate` via Vite's module runner; outputs
  git-ignored; never bundled, not in CI.
- **Rationale:** reuses the tested rules; no duplicated formulas; zero cost.
- **Evidence:** 9,000 sessions in ~2.6 s; two runs byte-identical; 0 invariant violations.
- **Trade-offs:** player models are uncalibrated assumptions; no rendering/device timing.
- **Status:** accepted (CP-005, v0.4.0).
- **Reconsider when:** real human telemetry exists, or models need calibration.

## Product

### D-P1 Single-input timing mechanic
- **Decision:** one tap anywhere; the outcome depends only on timing vs. target colour.
- **Evidence:** PT-001 clarity 4/5, responsiveness 5/5. **Status:** accepted.

### D-P2 Escalating tension through rotation speed
- **Decision:** +5 °/s per successful shot up to 240 °/s; misses do not slow the ring.
- **Evidence:** PT-001 "increasing tension" positive. **Status:** accepted.

### D-P3 No direct waiting penalty
- **Decision:** not tapping costs nothing; only wrong taps lose lives. **Status:** accepted.
- **Reconsider when:** playtests show passive play is a problem.

### D-P4 No score deduction on miss
- **Decision:** a miss costs a life and resets combo, never points. **Status:** accepted.

### D-P5 Combo is feedback only
- **Decision:** no multiplier. **Status:** accepted. **Reconsider when:** scoring depth is needed (GDD open question).

### D-P6 Preserve Classic balance
- **Decision:** Classic (see [GDD.md](GDD.md)) is the default and accepted baseline.
- **Evidence:** PT-004 "Classic remains the preferred prototype baseline". **Status:** accepted.

### D-P7 Relax and Hardcore are experimental
- **Decision:** keep both profiles; not validated difficulty modes; not exposed in UI.
- **Evidence:** PT-004 (Relax irritating after ~10 s; Hardcore tense). **Status:** accepted.

### D-P8 Hearts replace dots for lives
- **Evidence:** PT-002 (dots unclear) → CP-003A → PT-003 (understandable). **Status:** accepted.

### D-P9 Stronger life-loss feedback; temporary HUD overlap accepted
- **Decision:** `FEEDBACK.lifeLoss` = ×2.4 swell, 64 shards, ~850 ms; the brief overlap of
  neighbouring heart, score and MISS label is accepted.
- **Evidence:** PT-004 (insufficient) → CP-004A → PT-005 (overlap not disruptive).
- **Status:** accepted. **Reconsider when:** a playtester reports confusion from the overlap.

### D-P10 No background music yet
- **Status:** accepted for the prototype (effects only).

### D-P11 No monetization, backend, social systems or analytics in the prototype
- **Status:** accepted. **Reconsider when:** an investment gate is passed ([METHODOLOGY.md](METHODOLOGY.md)).

## Process

### D-X1 Product Owner performs final acceptance
Real-device playtest and acceptance of every milestone; release decisions. **Status:** accepted.

### D-X2 ChatGPT reviews and specifies
Principal Game Designer: specifications, independent review of PRs/CI, playtest interpretation. **Status:** accepted.

### D-X3 Claude Code implements approved scope
Implements, verifies, reports deviations, opens PRs; never merges or tags without explicit approval. **Status:** accepted.

### D-X4 Real-device verification for UX changes
Emulation results are reported as such; feel/audio changes need a real-device playtest. **Status:** accepted.

### D-X5 Release tags after acceptance
Tags `v0.0.1`, `v0.1.0`, `v0.2.0`, `v0.3.0` were created by the Product Owner after acceptance
(the agent environment cannot push tags). **Status:** accepted.

### D-X6 GitHub is the external project memory
No reliance on AI conversation history; [HANDOFF.md](HANDOFF.md) must be sufficient. **Status:** accepted.

### D-X7 Documentation checkpoints are mandatory
After each accepted milestone, follow the maintenance protocol in [METHODOLOGY.md](METHODOLOGY.md#documentation-maintenance-protocol). **Status:** accepted.
