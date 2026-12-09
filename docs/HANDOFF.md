# Handoff — continuing COLOR PULSE without chat history

Everything needed is in this repository. Previous AI conversations are not required.

| | |
|---|---|
| Repository | https://github.com/Gorniachok24/color-pulse |
| Production | https://gorniachok24.github.io/color-pulse/ (`?profile=relax|hardcore`, `&debug` for diagnostics) |
| Accepted release | v0.3.0 — Remote Config & Balance (tag `v0.3.0` → `6553102`) |
| Status | [PROJECT_STATUS.md](PROJECT_STATUS.md) |
| Current milestone | M5 — Automated Playtesting: CP-005 — in review, candidate v0.4.0 (accepted release stays v0.3.0 until acceptance) |

## Team roles
- **Product Owner (human):** vision and priorities; approves scope, balance and feel; real-device
  playtests; final acceptance; merges PRs; creates release tags.
- **ChatGPT — Principal Game Designer:** product/architecture consultant; writes milestone
  specifications; independently reviews PRs and CI; interprets playtests; maintains methodology.
- **Claude Code — Senior Developer:** implements approved specs; verifies; reports deviations,
  limitations and risks; opens PRs; never merges or tags without explicit approval.
- **GitHub:** version control, project memory, CI/CD, releases, hosting.

## Reading order
1. [AGENTS.md](../AGENTS.md) — rules (Claude: also [CLAUDE.md](../CLAUDE.md)).
2. [PROJECT_STATUS.md](PROJECT_STATUS.md) — where we are, open issues.
3. [ROADMAP.md](ROADMAP.md) — history and next milestone.
4. [GDD.md](GDD.md) — the game and its rules.
5. [DECISIONS.md](DECISIONS.md) — what must be preserved and why.
6. Task-specific: [TECH.md](TECH.md), [CONFIG.md](CONFIG.md), [PLAYTESTS.md](PLAYTESTS.md),
   [METHODOLOGY.md](METHODOLOGY.md), [COST_LOG.md](COST_LOG.md), [SIMULATION.md](SIMULATION.md).

## Current state in one paragraph
A complete single-tap neon arcade prototype runs on GitHub Pages: rotating four-colour ring,
PERFECT/HIT/MISS judged at the input timestamp, three hearts, speed ramp, Game Over and
restart, strong procedural VFX and Web Audio, reduced-motion support, and balance loaded from
validated JSON profiles (Classic default; Relax/Hardcore experimental). All milestones M1–M4
were accepted after real-iPhone playtests by the Product Owner; the CP-DOC-001 documentation
checkpoint is accepted. M5 (CP-005, deterministic synthetic playtesting, candidate v0.4.0) is in
review ([SIMULATION.md](SIMULATION.md)). Open issues: flaky headless
smoke timing, single-device testing, unverified iOS audio edge cases, no live test of
config-only publishing, no commercial validation, no measured AI cost
([PROJECT_STATUS.md § Open issues](PROJECT_STATUS.md#open-issues-and-limitations)).

## Prompt to start a new AI conversation
```
You are joining the COLOR PULSE project (mobile browser arcade game, first experiment of an
"AI Game Factory"). Repository: https://github.com/Gorniachok24/color-pulse
Do not rely on any previous conversation. Read, in order: AGENTS.md, docs/PROJECT_STATUS.md,
docs/ROADMAP.md, docs/GDD.md, docs/DECISIONS.md; then only the docs relevant to the task.
Verify the current main commit, latest release tag and open PRs against PROJECT_STATUS.md and
report any mismatch before making changes.
Your role: <Principal Game Designer | Senior Developer | Reviewer>.
Task: <CP-xxx — paste the approved specification here>.
Constraints: approved scope only; zero extra cost; no new dependencies without approval;
work on a branch and open a PR; do not merge or tag; separate verified facts from
assumptions; never invent metrics; stop at the acceptance criteria and report.
```
