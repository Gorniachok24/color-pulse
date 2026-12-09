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
    ring.ts             Sector geometry & angle lookup
    layout.ts           Portrait layout from screen size
    viewport.ts         Backing-store size for crisp high-DPI rendering
    palette.ts          Neon colours
    version.ts          APP_VERSION (injected from package.json)
  scenes/
    SmokeTestScene.ts   CP-001 smoke test (rendering + input only)
tests/                  Vitest specs for src/core
```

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
