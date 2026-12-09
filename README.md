# COLOR PULSE

AI-assisted mobile arcade game prototype — portrait, single-tap, neon minimalist.
Built with **Phaser 3 + TypeScript + Vite**.

Accepted release: **v0.4.0 — Automated playtesting** (M5). Prototype release **v1.0.0**
(M6, CP-006) is in review — [`docs/RETROSPECTIVE.md`](docs/RETROSPECTIVE.md),
device checklist [`docs/RELEASE_CHECKLIST.md`](docs/RELEASE_CHECKLIST.md).
Balance is loaded from editable JSON profiles (`?profile=classic|relax|hardcore`)
with strict validation and safe fallback — see [`docs/CONFIG.md`](docs/CONFIG.md).
Earlier: synthetic playtesting (v0.4.0), remote config (v0.3.0), game feel (v0.2.0),
core loop (v0.1.0) — [`docs/ROADMAP.md`](docs/ROADMAP.md).
Rules: [`docs/GDD.md`](docs/GDD.md).

- Live build: https://gorniachok24.github.io/color-pulse/ (accepted release **v0.4.0**)
- Experimental first project of an *AI Game Factory* — see [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md).

## Project documentation

| Start here | |
|---|---|
| [`AGENTS.md`](AGENTS.md) | Rules for any AI agent (Claude: [`CLAUDE.md`](CLAUDE.md)) |
| [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md) | Current state, open issues |
| [`docs/HANDOFF.md`](docs/HANDOFF.md) | Continue the project without chat history |

| Reference | |
|---|---|
| [`docs/GDD.md`](docs/GDD.md) | Game design, rules, feedback |
| [`docs/TECH.md`](docs/TECH.md) | Architecture, build, deploy, testing |
| [`docs/CONFIG.md`](docs/CONFIG.md) | Balance JSON fields and editing workflow |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | Milestones M0–M6 |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Decision log |
| [`docs/PLAYTESTS.md`](docs/PLAYTESTS.md) | Real-device playtests |
| [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) | Production principles and proposed frameworks |
| [`docs/COST_LOG.md`](docs/COST_LOG.md) | Resource and cost tracking |

## Requirements

Node.js **20.19+** (CI uses Node 22) and npm.

## Setup

```bash
npm ci
```

## Develop

```bash
npm run dev
```

Opens on `http://localhost:5173/`. The server listens on the LAN, so a phone
on the same Wi-Fi can open `http://<your-computer-ip>:5173/`.

## Check (same as CI)

```bash
npm run typecheck
npm test
npm run build
```

or all three: `npm run check`. Preview the production build with `npm run preview`.

Synthetic playtests (opt-in, deterministic): `npm run simulate` — see [docs/SIMULATION.md](docs/SIMULATION.md).

## Deploy (GitHub Pages)

Deployment is automatic via `.github/workflows/deploy-pages.yml` on every push to `main`.

One-time setup by a repository admin:

1. GitHub → repository **Settings → Pages**.
2. **Build and deployment → Source: GitHub Actions**.
3. Merge to `main` (or run the *Deploy to GitHub Pages* workflow manually from the **Actions** tab).

The site is served at `https://gorniachok24.github.io/color-pulse/`. Asset URLs are
relative (`base: './'`), so the repository subpath works without extra configuration.

## Open on iPhone

1. Open Safari and go to `https://gorniachok24.github.io/color-pulse/`.
2. Hold the phone in portrait. Tap to start, then tap when the sector matching the ball's colour is under the ▲.
3. Optional full-screen: Share → **Add to Home Screen**, then launch from the icon.
