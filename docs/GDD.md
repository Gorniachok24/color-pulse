# COLOR PULSE — Game Design Document

> Owner: Principal Game Designer.
> Status: **v0.1.0 — first playable (CP-002)**. Core loop implemented as
> specified in §3. Remote balance config, audio and art polish are future work.

## 1. Product vision

COLOR PULSE is a **portrait, single-tap, neon minimalist mobile arcade game**.

The player observes a rotating ring made of four coloured sectors and taps
when the sector matching the central ball's colour aligns with a **fixed
upward shooting direction**.

## 2. Future gameplay specification

| Parameter | Value |
|---|---|
| Ring | 4 coloured sectors of **80°** each, separated by **10°** gaps |
| Starting lives | **3** |
| Initial rotation speed | **80°/s** |
| Speed increase per successful hit | **+5°/s** |
| Maximum speed | **240°/s** |
| Normal hit | **10 points** |
| Perfect hit | **20 points** — within the central **20°** of the matching sector |
| Combo | Consecutive hits increase combo |
| Miss | Removes one life and resets combo |
| Hit evaluation | At the **exact input moment** (not on the next frame / animation end) |
| Game over | At zero lives |
| Restart | Immediate |
| Target session length | **30–60 s**, subject to playtesting |

### Presentation

- Neon minimalist art direction on a dark navy background.
- Strong visual and audio feedback on every input and outcome.
- Procedural graphics only (no external art assets).

### Configuration

- Balance values loaded from a **remote JSON** balance configuration
  (with bundled defaults as fallback).

### Explicitly out of scope for the prototype

No meta-progression, accounts, ads, shop or backend.

## 3. Implemented rules — v0.1.0 (CP-002)

All numbers live in `src/core/config.ts` (`DEFAULT_CONFIG`).

### Ring

- Rotates **clockwise**. Shooting direction is fixed **straight up**.
- 4 sectors at 90° intervals, each 80° wide, four 10° gaps.
- Colours clockwise from sector 0: **mint, pink, yellow, violet**.
- The central 20° (perfect zone) of each sector has a subtle bright band.

### Shot evaluation (on `pointerdown`)

The ring angle and target colour are captured **at the input timestamp** and
evaluated immediately. Let *d* = |angle between the shooting direction and the
centre of the sector under it|:

| Condition | Outcome |
|---|---|
| matching colour, d ≤ 10° | **PERFECT** (+20) |
| matching colour, 10° < d ≤ 40° | **HIT** (+10) |
| wrong colour (d ≤ 40°) | **MISS** |
| gap (40° < d ≤ 45°) | **MISS** |

Both window edges are **inclusive** (exactly 10° = PERFECT, exactly 40° = HIT).

- Exactly one outcome per accepted input; inputs within **180 ms** of the
  previous accepted input are ignored (input lock).
- Animations are cosmetic and never change the evaluated result.

### Session

| | Value |
|---|---|
| Start | score 0, lives 3, combo 0, speed 80°/s |
| HIT / PERFECT | +10 / +20 points, combo +1, speed +5°/s (max 240°/s) |
| MISS | −1 life, combo → 0, speed unchanged |
| Combo | feedback only (no multiplier) |
| Next target | uniform random over 4 colours after each resolved shot (repeats allowed) |
| Idle | waiting never costs lives |
| Game over | at 0 lives: ring stops, gameplay input rejected |
| Restart | resets score, lives, combo, speed, ring angle, target, timers and animations |

**Deterministic initial state:** ring angle **235°**, first target **mint**.
The mint sector's centre starts 80° counter-clockwise of the shooting
direction, so at 80°/s it enters the hit window after **0.5 s** and is centred
after **1.0 s**. After that the target is random.

### Game states

- **READY** — title, "Match the color. Tap to shoot.", PLAY button. Ring is
  static. A tap anywhere starts; the starting tap is **not** a shot (and arms
  the input lock).
- **PLAYING** — score (top), three life dots, combo (shown from ×2), rotating
  ring, ball in the target colour, shooting lane + ▲ indicator, hint text for
  the first 3 attempts.
- **GAME OVER** — overlay with final score, best combo, PLAY AGAIN button.
  Only a tap on the button restarts, and only ≥ 400 ms after the overlay has
  faded in (prevents accidental restarts from frantic tapping). The restart
  tap is not a shot.

### Feedback

| Event | Feedback |
|---|---|
| Any shot | ball scale pulse, projectile to the ring, impact marker |
| HIT | particles in target colour, ring flash, floating "+10" |
| PERFECT | stronger burst (+ white sparks), white ring flash, "PERFECT +20" |
| MISS | red ✕ marker, red screen flash, light screen shake, "MISS", life-dot burst |
| Combo | combo label pulse |
| Game over | 450 ms pause, overlay fade-in, button pop |

The **impact marker is attached to the ring** at the captured angle, so it
stays on the sector/gap that was actually hit while the ring keeps rotating.
Floating text appears between the lives and the ring, never over the ball.

## 4. Geometry conventions (shared with engineering)

- Angles in degrees; **0° = straight up** (the shooting direction), growing
  **clockwise** on screen.
- Sector *i* occupies ring-local `[i·90° + 5°, i·90° + 85°)`; gaps straddle
  0°, 90°, 180°, 270°.
- `worldAngle = localAngle + ringRotation`.
- Implemented and unit-tested in `src/core/ring.ts` and `src/core/shot.ts`.

## 5. Open questions for design

- Perfect-hit window at high speed: keep 20° or scale with speed?
- Should the same colour be allowed many times in a row (currently yes, uniform)?
- Combo multiplier (currently feedback only).
- Session length: 32 successful shots reach max speed; tune after playtests.
