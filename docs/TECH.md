# COLOR PULSE — Technical Design

## Stack

| Concern | Choice | Why |
|---|---|---|
| Engine | Phaser 3.90 (pinned) | Mature 2D WebGL/Canvas engine, good mobile input |
| Language | TypeScript 5.9, `strict` + `noUncheckedIndexedAccess` | Safety |
| Bundler / dev server | Vite 8 | Fast, zero-config TS |
| Unit tests | Vitest 5 (node environment) | Shares Vite config |
| Hosting | GitHub Pages via GitHub Actions | Free static hosting, no backend |

Runtime dependencies: **phaser only**. Dev dependencies: typescript, vite, vitest.

## Source layout

```
index.html              Mobile meta tags (viewport-fit=cover, no zoom)
src/
  main.ts               Boot: Phaser.Game, DPR sizing, resize & iOS gesture guards
  style.css             Locked full-screen shell, safe-area insets
  core/                 PURE logic — no Phaser/DOM imports, unit-tested
    config.ts           GameConfig type, DEFAULT_CONFIG, validateConfig, resolveConfig
    shot.ts             evaluateShot(): PERFECT / HIT / MISS from a captured angle
    session.ts          GameSession: phases, score, lives, combo, speed, lock, clock
    ring.ts             Sector geometry & angle helpers
    layout.ts           Portrait layout from screen size
    viewport.ts         Backing-store size for crisp high-DPI rendering
    palette.ts          Neon colours (mint, pink, yellow, violet)
    version.ts          APP_VERSION (injected from package.json)
  scenes/
    GameScene.ts        READY / PLAYING / GAME OVER rendering, input routing, FX
tests/                  Vitest specs for src/core
```

### Gameplay core

- `GameSession` owns all rules. It is constructed with a `GameConfig` and an
  injectable `rng: () => number` (deterministic tests), and is driven only by
  explicit timestamps: `start(t)`, `shoot(t)`, `restart(t)`, `advanceTo(t)`,
  `resync(t)`. It never reads a clock itself.
- `shoot(t)` first captures `angleAt(t)` and the current target, then
  evaluates with `evaluateShot()`, then updates state. It returns either a
  `ShotResult` (everything the renderer needs, including the captured angle)
  or `{ accepted: false, reason: 'locked' | 'not-playing' }`.
- **Exact input moment:** the scene passes the DOM event's `timeStamp`
  (same clock as `performance.now()`), falling back to `performance.now()`
  if the timestamp is missing or implausible. `angleAt(t)` extrapolates
  forward from the last frame (≤ `maxStepMs`) or rewinds (≤
  `maxInputRewindMs`), so a tap between frames is judged at its own time.
- **Backgrounding:** `advanceTo` clamps each step to `maxStepMs` (100 ms), and
  the scene calls `resync(now)` on Phaser's `VISIBLE` event, so resuming
  never jumps the ring.
- **Config:** `DEFAULT_CONFIG` holds every balance number. `resolveConfig(overrides)`
  merges a partial object (e.g. a future remote JSON) and validates it. No
  network code exists yet.

### Rendering (GameScene)

- One `pointerdown` router dispatches by phase: READY → `start`, PLAYING →
  `shoot`, GAME OVER → PLAY AGAIN hit-test (after a short guard).
- Ring rotation is set from `session.snapshot().ringAngleDeg` every frame.
- FX objects live in `fxLayer` (screen space) or `ringFx` (rotates with the
  ring — used for impact markers). Restart calls `clearTransientFx()`:
  kills all tweens and timers, destroys FX objects and particles, resets
  camera effects.
- Debug hook: with `?debug` in the URL, `window.__colorPulse.snapshot()`
  exposes read-only session state for automated smoke tests.

### Architectural rule: logic ≠ rendering

`src/core/**` must never import Phaser or touch the DOM. Scenes read state
from core modules and draw it. Future gameplay (scoring, lives, combo,
speed curve, hit evaluation, balance config) goes into `src/core/` as pure,
deterministic, time-injected code with unit tests; scenes only translate
input events into core calls and render the results.

Hit evaluation must use the ring angle **at the input timestamp**, not at
the next `update()`; core functions therefore take explicit angle/time
arguments.

## Mobile Safari handling

- `viewport-fit=cover` + CSS `env(safe-area-inset-*)`: the `#game` box is
  inset from notch / Dynamic Island / home indicator; the body's navy fill
  covers the unsafe edges.
- No scrolling or zoom: `overflow:hidden`, `position:fixed` body,
  `overscroll-behavior:none`, `touch-action:none`, and `preventDefault` on
  `touchmove`, `gesturestart/gesturechange` (iOS pinch) and `dblclick`.
- Input uses `pointerdown` (→ `touchstart`), never `click`/`pointerup`, so
  feedback appears on the next frame.
- **High-DPI:** Phaser runs in `Scale.NONE`; the backing store is
  `CSS size × devicePixelRatio` (capped at 3) and the canvas element is forced
  to 100 % of its box via CSS. Phaser maps pointers through
  `getBoundingClientRect()`, so input coordinates stay correct. On
  `resize` / `orientationchange` / `visualViewport.resize` the game is
  resized and the scene re-lays out from `computeLayout()`.
- Landscape / tablets: content is constrained to a 9:16 column.

## Build & deployment

- `vite.config.ts` uses `base: './'` → all asset URLs in `dist/index.html`
  are relative, so the same build works at `/` and at the Pages subpath
  `/color-pulse/` (verified by serving `dist/` under `/color-pulse/`).
- `.github/workflows/ci.yml`: on every PR and push to `main` →
  `npm ci`, typecheck, test, build.
- `.github/workflows/deploy-pages.yml`: on push to `main` (or manual run) →
  same checks, then `upload-pages-artifact` + `deploy-pages`.
- One-time repository setting: **Settings → Pages → Source: GitHub Actions**.
- Live URL: `https://gorniachok24.github.io/color-pulse/`.

## Versioning

`package.json` `version` is the single source of truth; Vite injects it as
`__APP_VERSION__`, shown in the bottom-right corner.
