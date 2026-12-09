# CLAUDE.md — COLOR PULSE project rules

## Roles
- **Product Owner** (human): accepts milestones, merges PRs.
- **Principal Game Designer**: owns vision, gameplay spec, balance, acceptance criteria (`docs/GDD.md`).
- **Lead Developer** (Claude): architecture, implementation, tests, delivery (`docs/TECH.md`).

## Workflow
1. Work only on the milestone in scope (CP-xxx). Do not implement future specs early.
2. Never commit to `main`. Use a feature branch, push, open a PR, **do not merge it**.
3. Before reporting done, run and report the real output of:
   `npm run typecheck`, `npm test`, `npm run build` (or `npm run check`).
4. Separate *verified* results from *assumptions* in every report.
5. If blocked by permissions/environment, state the exact blocker and the minimal human action.
6. Bump `package.json` `version` when a milestone changes user-visible behaviour.

## Engineering rules
- Dependencies: keep minimal. Runtime = `phaser` only. Pin exact versions. Ask before adding any.
- Graphics: procedural only (Phaser Graphics / Text). No external art, fonts or CDNs.
- **Logic is separate from rendering**: `src/core/**` is pure TypeScript — no Phaser, no DOM —
  and every rule there has Vitest coverage. Scenes only render core state and forward input.
- Gameplay time must be injectable; evaluate hits at the input moment, never on a later frame.
- Input: react on `pointerdown`, never `click`/`pointerup`.
- Layout: compute from `computeLayout()`; respect safe areas; portrait-first.
- Asset/URL paths must be relative (Vite `base: './'`) so GitHub Pages subpath works.
- No backend, accounts, ads, analytics or secrets. Never commit credentials or `.env` files.
- TypeScript `strict`; no `any` without a comment explaining why.

## Commands
```bash
npm ci            # install
npm run dev       # dev server (LAN-accessible via --host)
npm run check     # typecheck + test + build
npm run preview   # serve production build
```
