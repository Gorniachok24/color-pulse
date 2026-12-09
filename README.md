# COLOR PULSE

AI-assisted mobile arcade game prototype — portrait, single-tap, neon minimalist.
Built with **Phaser 3 + TypeScript + Vite**.

Current milestone: **CP-003 — Game feel & juice** (`v0.2.0`): tap when the ring
sector matching the ball's colour reaches the top. PERFECT / HIT / MISS, score,
combo, three lives, speed ramp, Game Over and instant restart — now with idle
and tap animation, sector pulses, particles, floating text, miss vignette and
shake, staged Game Over with confetti, procedural Web Audio with a sound
toggle, and `prefers-reduced-motion` support.
Rules: [`docs/GDD.md`](docs/GDD.md).

- Live build (after merge to `main` and Pages enabled): https://gorniachok24.github.io/color-pulse/
- Architecture & deployment: [`docs/TECH.md`](docs/TECH.md)
- Project rules: [`CLAUDE.md`](CLAUDE.md)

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
