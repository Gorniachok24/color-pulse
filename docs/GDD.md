# COLOR PULSE — Game Design Document

> Owner: Principal Game Designer. Status: **vision + future specification**.
> CP-001 implements only the technical foundation; none of the gameplay
> rules below are implemented yet.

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

## 3. Geometry conventions (shared with engineering)

- Angles in degrees; **0° = straight up** (the shooting direction), growing
  **clockwise** on screen.
- Sector *i* occupies ring-local `[i·90° + 5°, i·90° + 85°)`; gaps straddle
  0°, 90°, 180°, 270°.
- `worldAngle = localAngle + ringRotation`.
- Implemented and unit-tested in `src/core/ring.ts`.

## 4. Open questions for design

- Ring rotation direction (clockwise only, or alternating?).
- Does tapping in a gap count as a miss? (Assumed yes.)
- Ball colour selection rule after each hit (random / never-repeat / weighted).
- Perfect-hit window at high speed: keep 20° or scale with speed?
