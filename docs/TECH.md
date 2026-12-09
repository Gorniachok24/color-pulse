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
    balance.ts          Balance JSON schema: strict validation, safe ranges, profile allowlist
    shot.ts             evaluateShot(): PERFECT / HIT / MISS from a captured angle
    session.ts          GameSession: phases, score, lives, combo, speed, lock, clock
    ring.ts             Sector geometry & angle helpers
    layout.ts           Portrait layout from screen size
    viewport.ts         Backing-store size for crisp high-DPI rendering
    palette.ts          Neon colours (mint, pink, yellow, violet)
    version.ts          APP_VERSION (injected from package.json)
  config/
    loadBalance.ts      Fetch profile JSON (timeout, no-store), fall back to bundled Classic
  feedback/             PURE — no Phaser/DOM, unit-tested
    config.ts           FeedbackConfig, FEEDBACK values, resolveFeedback (reduced motion), validateFeedback
    math.ts             allocateParticles (cap), countUpValue, lerpRange, attackRecovery envelope
  audio/
    AudioFeedback.ts    Procedural Web Audio tones, lazy/unlockable context, injectable factory
    soundPreference.ts  Sound on/off persisted in localStorage (fail-safe)
  fx/
    FeedbackFx.ts       Phaser VFX: pooled emitters, sector pulses, vignette, waves, floating text
  scenes/
    GameScene.ts        READY / PLAYING / GAME OVER rendering, input routing, idle/tap tweens
  simulation/           PURE synthetic playtesting (CP-005), never bundled — docs/SIMULATION.md
scripts/simulate.mjs    `npm run simulate`: loads src/simulation via Vite's module runner
tests/                  Vitest specs for src/core, src/feedback, src/audio, src/simulation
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
- **Config:** `DEFAULT_CONFIG` holds every number. Balance values can come
  from `public/config/<profile>.json` (v0.3.0, see [CONFIG.md](CONFIG.md)):
  `main.ts` awaits `loadBalance()` **before** creating the Phaser game and
  passes the result to `new GameScene(balance)`. `validateBalanceFile()`
  checks the untrusted JSON strictly; `toGameConfig()` maps it through
  `resolveConfig()` → frozen `GameConfig`. The session never sees anything
  else, so formulas are not duplicated and PLAY AGAIN reuses the same object.
  Any failure (HTTP, network, 2 s timeout, malformed JSON, invalid values,
  schema, profile mismatch) → bundled Classic (`BUNDLED_CLASSIC`, derived from
  `DEFAULT_CONFIG`) with the reason in the `?debug` panel /
  `__colorPulse.balance()`. The fetch URL is `import.meta.env.BASE_URL +
  'config/<allowlisted profile>.json?v=<time>'` (relative, works under
  `/color-pulse/`). CI runs `npm run validate:config` before build/deploy.

### Rendering (GameScene)

- One `pointerdown` router dispatches by phase: READY → `start`, PLAYING →
  `shoot`, GAME OVER → PLAY AGAIN hit-test (after a short guard).
- Ring rotation is set from `session.snapshot().ringAngleDeg` every frame.
- FX objects live in `fxLayer` (screen space) or `ringFx` (rotates with the
  ring — sector pulses and impact markers). Restart calls `clearSessionFx()`:
  `tweens.killAll()`, `time.removeAllEvents()`, `FeedbackFx.clear()` (kills
  particles, releases pooled texts, removes markers/waves, hides vignette,
  resets camera FX), then restarts the idle tweens.
- Ball hierarchy `ballRoot > ballPunch > ballBreath > [glow, core]`: the tap
  squash and the idle breathing scale different containers, so tweens never
  fight; idle is paused during the squash and resumed after it.
- Debug hook: with `?debug` in the URL, `window.__colorPulse` exposes
  `snapshot()` (session state), `config` and `stats()` (live particles,
  floating texts, FX objects, tween count, pulse scale, reduced motion,
  audio state) for automated smoke tests.

### Feedback / VFX / audio (v0.2.0)

- `src/feedback/config.ts` holds every effect number (durations, scales,
  particle counts/ranges, tones). It is pure and validated by tests; the
  scene and `FeedbackFx` only read it. `resolveFeedback(base, {reducedMotion})`
  returns a scaled copy when `prefers-reduced-motion: reduce` matches (listened
  to live via `matchMedia`).
- Particles: four long-lived `ParticleEmitter`s (hit, perfect, accent,
  confetti) are created once and fired with `explode()`. Bursts request
  `allocateParticles(requested, alive, maxActive=150)` so the total never
  exceeds the cap. Phaser gotcha: `emitter.updateConfig()` only overrides keys
  present in the original config; we keep the full config and call
  `setConfig({...current, ...patch})` on layout.
- Floating texts are a small pool of `Text` objects, reused after fade-out.
- Vignette: one canvas-texture radial gradient image; each miss tweens from
  its current alpha (re-triggering never blinks to zero → no strobe).
- Shake: `camera.shake()` with intensity derived from logical px × DPR.
- Hearts: `src/feedback/heart.ts` (pure, tested) builds the heart polygon;
  `drawHeart()` in `FeedbackFx` fills it. `FeedbackFx.loseLife()` swells a
  copy of the HUD heart, then a delayed call (scene clock, removed on restart)
  swaps it for a burst from a dedicated `heartEmitter` that shares the
  global particle cap.
- Phaser's own audio is disabled (`audio.noAudio`).

### Audio on iOS Safari (CP-003A)

Phaser delivers taps on `touchstart` (it listens to touch events, and handles
them synchronously). On iOS, `touchstart` is **not** a user-activation event;
only `touchend`, `pointerup`, `click` and `keydown` are. An AudioContext
created or resumed there stays `suspended`. `AudioFeedback` therefore:

1. `unlock(source)` is called from pointerdown (works on desktop, where
   mousedown activates) **and** from capture-phase document listeners for
   `touchend` / `pointerup` / `mouseup` / `click` / `keydown` — on iOS the
   latter is the call that starts output. It is a no-op once `running`.
2. Inside the gesture it plays a 1-sample silent `AudioBuffer` and calls
   `resume()`; results (ok / NotAllowedError …) are recorded.
3. `navigator.audioSession.type = 'playback'` (Safari 16.4+) while sound is
   on, so effects use the media channel rather than the ringer-muted ambient
   channel; `'ambient'` while sound is off so other apps' audio is not
   interrupted. Config: `FEEDBACK.audio.sessionType`.
4. Recovery: on page visible it tries `resume()`; WebKit's `interrupted` /
   `suspended` states are retried on every gesture; a `closed` context, or one
   that refuses to resume on 3 consecutive activation gestures, is closed and
   rebuilt. Refusals on pointerdown are expected and do not count.
5. `play()` never throws; a skipped sound records why (`sound off`,
   `no context`, `ctx suspended` …).

**Diagnostics:** with `?debug`, a panel in the bottom-left shows context state,
sound on/off, audio-session type, unlock attempts (ok / failed), last unlock
transition, played / attempted sounds, last skip reason, last error and a
short state log. Tapping the panel plays a test sound (never a shot). The
same data is available as `window.__colorPulse.audio()`. Without `?debug`
nothing is created.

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
  `npm ci`, `validate:config`, typecheck, test, build.
- `.github/workflows/deploy-pages.yml`: on push to `main` (or manual run) →
  same checks, then `upload-pages-artifact` + `deploy-pages`.
- One-time repository setting: **Settings → Pages → Source: GitHub Actions**.
- Live URL: `https://gorniachok24.github.io/color-pulse/`.

## Testing

- **Unit tests (in repo, CI):** Vitest, `tests/*.test.ts` — 163 tests at v0.4.0 (139 at v0.3.0) covering
  rules, geometry, session, layout, feedback config, audio lifecycle, balance validation and
  config loading. Config files are validated by `tests/configFiles.test.ts`.
  CP-005 adds `tests/simulation.test.ts` (163 tests in total at v0.4.0 and v1.0.0).
- **Synthetic playtests (opt-in, not in CI):** `npm run simulate` — deterministic simulator on
  `GameSession`; outputs to git-ignored `sim-results/` ([SIMULATION.md](SIMULATION.md)).
- **Browser smoke tests (not in repo):** each milestone was additionally checked with
  ad-hoc Playwright scripts in the agent's scratch space (headless Chromium, iPhone 13 / SE
  emulation, build served under `/color-pulse/`), driven through the `?debug` hook
  `window.__colorPulse`. They are not versioned and not run in CI.
  Known issue: timing-sensitive checks (aiming a tap at a sector) are flaky in headless mode —
  CP-004A: 3 of 5 runs passed. CP-005 measured CDP latency ≈ 1–3 ms (not the main cause);
  failures appear at DPR 3 / low frame rate only; root cause not proven
  ([SIMULATION.md](SIMULATION.md#browser-smoke-investigation-cp-004a-flakiness)).
- Headless Chromium renders slower at DPR 3 (~20 fps); Phaser caps frame delta, so effect
  timings look stretched there. Measure effect timing at DPR 1.
- Real-device behaviour (feel, audio, performance) is verified only by Product Owner
  playtests ([PLAYTESTS.md](PLAYTESTS.md)).

## Versioning

`package.json` `version` is the single source of truth; Vite injects it as
`__APP_VERSION__`, shown in the bottom-right corner. Release tags (`v0.0.1`, `v0.1.0`,
`v0.2.0`, `v0.3.0`, `v0.4.0`) are created by the Product Owner after acceptance; history in
[ROADMAP.md](ROADMAP.md).
