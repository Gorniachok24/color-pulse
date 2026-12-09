# CLAUDE.md — COLOR PULSE project rules

Claude-specific rules. They are compatible with, and extend, the model-independent
[AGENTS.md](AGENTS.md) — read that and [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) first.

## Roles
- **Product Owner** (human): priorities, real-device playtests, acceptance, merges PRs, creates release tags.
- **Principal Game Designer** (ChatGPT): specs, balance, acceptance criteria, independent PR review (`docs/GDD.md`).
- **Senior Developer** (Claude Code): architecture, implementation, tests, delivery (`docs/TECH.md`).
See [docs/HANDOFF.md](docs/HANDOFF.md#team-roles).

## Workflow
1. Work only on the milestone in scope (CP-xxx). Do not implement future specs early.
2. Never commit to `main`. Use the permitted feature branch, push, open a PR, **do not merge it**.
   Do not create or push release tags.
3. Before reporting done, run and report the real output of:
   `npm run typecheck`, `npm test`, `npm run build` (or `npm run check`).
4. Separate *verified* results from *assumptions* in every report (reports to the PO in Russian).
5. If blocked by permissions/environment, state the exact blocker and the minimal human action.
6. Bump `package.json` `version` when a milestone changes user-visible behaviour.
7. After an accepted milestone, update docs per
   [the maintenance protocol](docs/METHODOLOGY.md#documentation-maintenance-protocol).

## Engineering rules
- Dependencies: keep minimal. Runtime = `phaser` only. Pin exact versions. Ask before adding any.
- Graphics: procedural only (Phaser Graphics / Text). No external art, fonts or CDNs.
- **Logic is separate from rendering**: `src/core/**` is pure TypeScript — no Phaser, no DOM —
  and every rule there has Vitest coverage. Scenes only render core state and forward input.
- Balance numbers come from `public/config/*.json` via `src/core/balance.ts` ([docs/CONFIG.md](docs/CONFIG.md));
  feedback numbers from `src/feedback/config.ts`. Prefer tuning over code changes.
- Gameplay time must be injectable; evaluate hits at the input moment, never on a later frame.
- Input: react on `pointerdown`, never `click`/`pointerup` (audio unlock also listens to touchend/click).
- Layout: compute from `computeLayout()`; respect safe areas; portrait-first.
- Asset/URL paths must be relative (Vite `base: './'`) so GitHub Pages subpath works.
- No backend, accounts, ads, analytics or secrets. Never commit credentials or `.env` files.
- TypeScript `strict`; no `any` without a comment explaining why.

## Commands
```bash
npm ci                   # install
npm run dev              # dev server (LAN-accessible via --host)
npm run check            # typecheck + test + build
npm run validate:config  # validate public/config/*.json
npm run preview          # serve production build
npm run simulate         # opt-in synthetic playtests (docs/SIMULATION.md)
```
