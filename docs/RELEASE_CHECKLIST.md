# v1.0.0 — final manual acceptance (iPhone Safari)

**Result (final):** the Product Owner ran the final iPhone Safari check on the production
build v0.4.0 — **9/9 passed, no remarks** ([PT-006](PLAYTESTS.md#pt-006--final-acceptance-m6--cp-006)).
v1.0.0 has no game code changes relative to v0.4.0. Per-item results were not recorded, so
this document does not map the PO's 9 checks onto the rows below. Kept as a reusable template.

URL: https://gorniachok24.github.io/color-pulse/ (reload once to bypass cache; up to ~10 min
CDN delay is possible).

| # | Check | Expected |
|---|---|---|
| 1 | Open the URL in portrait | READY screen, version **v1.0.0** bottom-right, no scrolling/zoom, nothing under the notch |
| 2 | Tap PLAY | Game starts; the PLAY tap is **not** a shot; sound plays on later events |
| 3 | Tap with the matching colour centred under ▲ | PERFECT +20 (centre) / HIT +10 (edge), particles, combo grows, ring speeds up |
| 4 | Tap on a wrong colour or gap | MISS + reason, red vignette, heart breaks, combo resets, no score loss |
| 5 | Double-tap quickly | Counts as one shot |
| 6 | Lose all hearts | Staged Game Over (score count-up, best combo, PLAY AGAIN); stray taps ignored |
| 7 | PLAY AGAIN | Score 0, full hearts, initial speed; previous effects gone |
| 8 | Sound toggle (corner) | Turns sound off/on; toggling is not a shot |
| 9 | Background Safari ~10 s, return | Ring does not jump; sound works after the next tap |
| 10 | `?profile=relax`, `?profile=hardcore` | 5 hearts / slower ring; 2 hearts / faster ring. Classic stays the default |
| 11 | Optional: `?debug` | Panel shows `source remote`, `classic-v1`, audio `running` |
| 12 | Overall | Taps feel instant; animation smooth; you would play again |

Already verified by the agent (CP-006, headless Chromium against the live site — **not** a
real-device test): three profiles load remotely (`classic-v1`, `relax-v1`, `hardcore-v1`;
unknown profile → Classic), correct starting lives/speed, start tap not a shot, scoring shots,
Game Over, input ignored after Game Over, PLAY AGAIN reset, no console or network errors.
Not verifiable by the agent: real touch latency, iOS audio, performance, safe areas on device.
