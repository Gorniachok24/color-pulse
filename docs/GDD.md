# COLOR PULSE — Game Design Document

> Owner: Principal Game Designer. Status: rules unchanged since **v0.3.0** (M1–M4); accepted release v1.0.0 (prototype closed). Implemented rules: §3;
> game feel: §3a; balance profiles: §3b. Project state: [PROJECT_STATUS.md](PROJECT_STATUS.md);
> design decisions and their evidence: [DECISIONS.md](DECISIONS.md); playtests: [PLAYTESTS.md](PLAYTESTS.md).

## 1. Product vision

COLOR PULSE is a **portrait, single-tap, neon minimalist mobile arcade game**.

The player observes a rotating ring made of four coloured sectors and taps
when the sector matching the central ball's colour aligns with a **fixed
upward shooting direction**.

**Core loop:** observe the rotating coloured ring → identify the target colour → time a tap →
immediate feedback → score and difficulty rise, or a life is lost → continue until Game Over →
replay.

**Visual direction:** Neon Minimalism / Reactive Arcade.

**Design goals:** immediate input response · clear rules · short sessions · escalating tension ·
satisfying successes · unambiguous negative feedback · strong replay motivation · minimal
content production.

## 2. Original gameplay specification (CP-001 brief — implemented in §3, §3b)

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
  (with bundled defaults as fallback) — implemented in v0.3.0, see §3b.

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
- **PLAYING** — score (top), three hearts (lives), combo (shown from ×2), rotating
  ring, ball in the target colour, shooting lane + ▲ indicator, hint text for
  the first 3 attempts.
- **GAME OVER** — overlay with final score, best combo, PLAY AGAIN button.
  Only a tap on the button restarts, and only ≥ 400 ms after the overlay has
  faded in (prevents accidental restarts from frantic tapping). The restart
  tap is not a shot.

### Feedback

The v0.1.0 feedback table is replaced by the v0.2.0 game-feel layer below
(section 3a). Rules above are unchanged by CP-003.

## 3a. Game feel — v0.2.0 (CP-003)

All values live in `src/feedback/config.ts` (`FEEDBACK`). Effects are purely
presentational: the shot outcome is decided by `GameSession.shoot()` before
any effect starts, and no effect delays or pauses the game clock (no hit stop).

| Event | Feedback |
|---|---|
| Idle (PLAYING) | ball "breathes" 1.00 → 1.07 → 1.00, 1400 ms cycle, Sine InOut; glow alpha pulses with it |
| Any accepted tap | ball squash to 0.90 (40 ms) and recover with overshoot (80 ms) ≈ 120 ms; idle breathing pauses during the squash; projectile 60 ms; impact marker on the ring at the captured angle |
| HIT | sector radial pulse to 1.12 (attack 60 ms, recovery 160 ms); 24 particles, 2–6 px, 100–260 px/s, 350–650 ms, sector colour; floating "+10" in sector colour; short rising sine tone |
| PERFECT | pulse to 1.20 (60 / 220 ms); 48 particles, 2–8 px, 150–380 px/s, 450–850 ms, 40 % white/gold accents; expanding light wave; gold-outlined "PERFECT +20"; bright three-note arpeggio |
| MISS | red peripheral vignette (attack 40 ms, fade 260 ms, centre transparent); camera shake 100 ms, 4 px; red ✕ at the actual impact point; floating "MISS" + "−1 LIFE · WRONG COLOR" or "−1 LIFE · GAP"; **the lost heart breaks** (see Lives HUD); low falling tone. Score is never reduced. |
| Score | HUD updates on the same input; short scale pulse |
| Combo | label pulse (unchanged) |

Pulses scale the sector about the ring centre inside a container that rotates
with the ring, so a sector's angular boundaries never change.

**Lives HUD (CP-003A).** Lives are three procedural neon hearts: saturated
red with a soft glow while active, dark silhouettes with a thin outline once
lost. On a miss the lost heart swells to ×2.4 with a white flash and a
brighter glow (0–80 ms), breaks into 64 small red shards at 140 ms, and the
shards spread (~2× the v0.2.0 distance), fall slightly and fade out by
850 ms (CP-004A). Remaining hearts never move. The same
effect plays for the final heart (shards render above the Game Over dim).
Shards count toward the global 150-particle budget; reduced motion uses
26 shards and a ×1.49 swell. Values: `FEEDBACK.lifeLoss`.

**Floating text** pops in with a slight overshoot (110 ms), rises fast and
decelerates, fades from 40 % of its life, total 650 ms. It lives in a fixed
band between the hearts and the ▲ indicator, so it never covers the
pointer, lives, score or ball. A new text hurries the previous one out
(≤ 2 visible).

**Game Over timeline** (starts 450 ms after the final miss so its feedback is
seen): 0 ms dim, 100 ms GAME OVER, 250 ms final score count-up + moderate
confetti (36 pieces, aimed away from text and button), 500 ms BEST COMBO,
700 ms PLAY AGAIN; everything settles by 1100 ms. PLAY AGAIN accepts taps
150 ms after it appears; earlier taps and taps elsewhere are ignored. The
result is not called a record (no records are tracked).

**Audio** (Web Audio API, no files): HIT, PERFECT, MISS and Game Over tones.
The AudioContext is created by the PLAY tap and started on the touchend of
that tap (iOS Safari only starts audio on touchend/click), resumed on every
later gesture if iOS suspended or interrupted it, and uses the iOS "playback"
audio session while sound is on (CP-003A). A speaker toggle in the top-right
corner switches sound on/off (remembered in `localStorage`); toggling is never
a shot. Missing or blocked audio never affects gameplay.

**Reduced motion** (`prefers-reduced-motion: reduce`): particles ×0.4, pulse
and idle amplitude ×0.35 / ×0.3, shake ×0.25, flashes ×0.5, no light wave.
No effect flashes faster than once per shot (no strobe).

## 3b. Balance profiles — v0.3.0 (CP-004)

Balance numbers live in `public/config/<profile>.json` (field reference and
editing workflow: [CONFIG.md](CONFIG.md)). Selected with `?profile=`.

| Parameter | Relax | **Classic** | Hardcore |
|---|---:|---:|---:|
| Starting lives | 5 | **3** | 2 |
| Initial speed (°/s) | 45 | **80** | 120 |
| Speed step (°/s) | 2 | **5** | 10 |
| Max speed (°/s) | 120 | **240** | 320 |

All other values equal Classic. Classic is the default and the accepted
baseline; Relax and Hardcore are **experimental**, not validated balance.
If a profile file is missing or invalid the game plays bundled Classic.

## 4. Geometry conventions (shared with engineering)

- Angles in degrees; **0° = straight up** (the shooting direction), growing
  **clockwise** on screen.
- Sector *i* occupies ring-local `[i·90° + 5°, i·90° + 85°)`; gaps straddle
  0°, 90°, 180°, 270°.
- `worldAngle = localAngle + ringRotation`.
- Implemented and unit-tested in `src/core/ring.ts` and `src/core/shot.ts`.

## 5. Open questions for design

Unresolved; none is scheduled. Evidence so far: [PLAYTESTS.md](PLAYTESTS.md).

- Relax feels too slow after ~10 s and Hardcore very tense (PT-004): retune or keep experimental only?

- MISS red is close to the pink sector; consider a different miss hue or shape-only cue.

- Perfect-hit window at high speed: keep 20° or scale with speed?
- Should the same colour be allowed many times in a row (currently yes, uniform)?
- Combo multiplier (currently feedback only).
- Session length: 32 successful shots reach max speed; tune after playtests.
