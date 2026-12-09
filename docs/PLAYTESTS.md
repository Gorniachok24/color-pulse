# Playtests

Individual qualitative playtests by the Product Owner on a real iPhone (Safari).
They are **not statistically representative research**. Ratings are 1–5.
Values below are as reported by the Product Owner and relayed in the milestone briefs;
dates were not recorded.

## PT-001 — First playable v0.1.0
| | |
|---|---|
| Mechanic clarity | 4/5 |
| Tap responsiveness | 5/5 |
| Hit satisfaction | 4/5 |
| Miss clarity | 3/5 |
| Replay desire | 4/5 |
| Difficulty | comfortable |
| Session duration | ~50 s (reported) |
| Best score | 390 (reported) |

Positive: increasing tension, immediate input response, colours.
Requested: stronger hit feedback, idle breathing, sector pulses, more varied and wider
particle bursts, red damage feedback, animated floating scores, sequential Game Over, confetti.
**Outcome:** M2 accepted; M3 scope defined (CP-003).

## PT-002 — Game feel v0.2.0
Build: CP-003.
| | |
|---|---|
| Tap responsiveness | 5/5 |
| Hit satisfaction | 5/5 |
| HIT/PERFECT distinction | 5/5 |
| Miss reason clarity | 4/5 |
| Audio | 1/5 — not audible |
| Replay desire | 4/5 |
| Performance | smooth |

Life indicators drawn as dots did not communicate life loss clearly; hearts with a visible
destruction animation were requested.
**Outcome:** corrective iteration CP-003A required.

## PT-003 — CP-003A
- Audio: audible. Sound toggle works.
- Hearts: understandable.
- The `?debug` audio diagnostic panel was not identified during the session.
- Not validated: every iOS audio recovery path (interruptions, backgrounding, silent switch).

**Outcome:** M3 accepted for the prototype; tag `v0.2.0`.

## PT-004 — Remote config v0.3.0
Build: CP-004.
- `?debug` reported source `remote`; config retained after PLAY AGAIN; audio and effects worked.
- Profiles observed as configured:

| Profile | Lives | Start °/s | Step °/s | Max °/s |
|---|---:|---:|---:|---:|
| Classic | 3 | 80 | 5 | 240 |
| Relax | 5 | 45 | 2 | 120 |
| Hardcore | 2 | 120 | 10 | 320 |

Observations:
- **Relax:** after ~10 s the low speed becomes irritating and creates a desire to close the game.
- **Hardcore:** interesting but highly tense.
- **Classic** remains the preferred prototype baseline.
- The Relax and Hardcore form answers were negative, but the qualitative notes showed working
  profiles with different experiences; the design reviewer interpreted them as experience
  feedback, not technical failures.
- Life loss was still insufficiently noticeable.

**Outcome:** remote configuration accepted; keep all three profiles; Relax/Hardcore stay
experimental; stronger life-loss feedback requested (CP-004A).

## PT-005 — CP-004A
| | |
|---|---|
| Heart destruction noticeable | yes |
| Life loss clearer | yes |
| Score/MISS overlap disruptive | no |
| Animation smooth | yes |

Original Product Owner note:
> «Все хорошо. Визуальная обратная связь стала мощнее, никакие перекрытия никак не влияют на
> геймплей и не путают игрока. Оставляем так.»
> *(“All good. Visual feedback is stronger; the overlaps do not affect gameplay or confuse the
> player. Keep it.”)*

Accepted life-loss parameters (`FEEDBACK.lifeLoss`, verified in `src/feedback/config.ts`):
swell ×2.4 over 80 ms; break at 140 ms; 64 particles at 100–290 px/s living 520–710 ms;
total ~850 ms; glow alpha 0.45; global particle budget 150.
Temporary visual overlap is an accepted prototype trade-off (decision D-P9).

**Outcome:** CP-004A accepted; tag `v0.3.0`.

## PT-006 — Final acceptance (M6 · CP-006)
Device / browser: real iPhone, Safari (Product Owner). Build actually tested: **v0.4.0**
(production at the time, `353901f`). Checklist: [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md).

- Result reported by the PO: **9/9 checks passed, no remarks.**
- v1.0.0 (`f9313cc`) contains **no game code changes** relative to v0.4.0 (verified:
  `git diff v0.4.0 v1.0.0` over `src/`, `public/`, `tests/`, `index.html` is empty); only
  documentation and the `package.json` version (shown as the in-game version label) changed.
- Not recorded: per-item results, ratings, session duration, which profiles were played.

**Outcome:** M6 accepted; tag `v1.0.0` → `f9313cc` created by the PO. Prototype closed.

## Template for the next playtest
```
## PT-00N — <build / task>
Device / browser: …   Build: vX.Y.Z (commit …)   Profile: …
Ratings: clarity · responsiveness · hit satisfaction · miss clarity · replay desire (1–5)
Observations (verbatim where useful): …
Issues found: …
Outcome / decision: …
```
