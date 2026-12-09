# Balance configuration (remote JSON) — v0.3.0

Gameplay balance is read at startup from a JSON file published with the site.
Changing a value needs **no source code change and no change to the JavaScript
bundle**: edit the JSON, merge, and the Pages deploy publishes it.

## Files

| Profile | File | Status |
|---|---|---|
| Classic (default) | [`public/config/classic.json`](../public/config/classic.json) | accepted baseline |
| Relax | [`public/config/relax.json`](../public/config/relax.json) | experimental |
| Hardcore | [`public/config/hardcore.json`](../public/config/hardcore.json) | experimental |

Served at `https://gorniachok24.github.io/color-pulse/config/<profile>.json`.

```json
{
  "schemaVersion": 1,
  "configId": "relax-v1",
  "profile": "relax",
  "description": "EXPERIMENTAL: slower ring, more lives. Not a validated balance.",
  "balance": {
    "startLives": 5,
    "startSpeedDegPerSec": 45,
    "speedStepDegPerSec": 2,
    "maxSpeedDegPerSec": 120,
    "scoreHit": 10,
    "scorePerfect": 20,
    "perfectHalfWindowDeg": 10,
    "hitHalfWindowDeg": 40,
    "inputLockMs": 180
  }
}
```

## Fields

| JSON field | Meaning | Unit | Allowed | Classic |
|---|---|---|---|---:|
| `schemaVersion` | File format version | — | exactly `1` | 1 |
| `configId` | Your label for this version (shown in `?debug`) | text | 1–64 chars `a-z 0-9 . _ -` | `classic-v1` |
| `profile` | Must equal the file name | — | `classic` / `relax` / `hardcore` | `classic` |
| `description` | Optional note | text | ≤ 200 chars | — |
| `balance.startLives` | Hearts at session start | lives | integer 1–5 | 3 |
| `balance.startSpeedDegPerSec` | Initial ring speed | °/s | 20–360 | 80 |
| `balance.speedStepDegPerSec` | Speed added per HIT/PERFECT | °/s | 0–30 | 5 |
| `balance.maxSpeedDegPerSec` | Speed cap | °/s | 20–360, ≥ start speed | 240 |
| `balance.scoreHit` | Points for HIT | points | integer 0–1000 | 10 |
| `balance.scorePerfect` | Points for PERFECT | points | integer 0–1000 | 20 |
| `balance.perfectHalfWindowDeg` | PERFECT tolerance (± from sector centre) | ° | 1–20, < HIT tolerance | 10 |
| `balance.hitHalfWindowDeg` | HIT tolerance (± from sector centre) | ° | 5–40 | 40 |
| `balance.inputLockMs` | Taps ignored this long after a shot | ms | integer 0–500 | 180 |

Why these limits: 5 hearts is what the HUD lays out; 360 °/s is one turn per
second (with the 100 ms frame clamp the ring never jumps more than 36°, under
half a sector); a HIT tolerance above 40° (half of an 80° sector) would let a
shot in a gap score; locks over 500 ms swallow intentional taps.

**Strict:** missing fields, unknown fields (typos), wrong types, `NaN`/`Infinity`,
fractions where integers are required, out-of-range or contradictory values,
another `schemaVersion`, or a `profile` that differs from the file name reject
the **whole file**. The game then runs the bundled Classic values (never a mix).
Ring geometry, colours and feedback/audio are not configurable.

## Choosing a profile

- `https://gorniachok24.github.io/color-pulse/` → Classic
- `…/color-pulse/?profile=classic` · `?profile=relax` · `?profile=hardcore`
- Any other value → Classic. URLs are never taken from the query string.
- Add `&debug` (e.g. `?profile=relax&debug`) to see the diagnostics panel:
  profile, configId, schema, source (`remote` / `bundled`), status, fallback
  reason and the effective values.

The file is loaded once before the game starts (timeout 2 s, `no-store` plus a
cache-busting `?v=`). The loaded values stay fixed for the whole visit,
including PLAY AGAIN; reload the page to pick up a newly published file.

## Product Owner workflow

1. **Edit** — on GitHub open `public/config/<profile>.json` → ✏️ *Edit this
   file*. Change the numbers and bump `configId` (e.g. `relax-v2`) so you can
   confirm it in `?debug`. Choose *Create a new branch … and start a pull
   request* and propose the change.
2. **Validate & publish** — the PR's **CI** check runs `npm run validate:config`
   (plus the normal tests and build). Red = the file is invalid; the log names
   the field (e.g. `balance.startLives=7 outside 1…5`). Green → merge. The
   *Deploy to GitHub Pages* workflow validates again and publishes in ~1–2 min.
   If validation fails on `main`, nothing is deployed and the live game keeps
   the previous version.
3. **Play** — open `https://gorniachok24.github.io/color-pulse/?profile=<profile>&debug`
   and check `configId` and `source remote` in the panel. GitHub Pages may
   cache for up to ~10 min at the CDN; reload if you still see the old id.
4. **Restore** — on GitHub open the file → *History* → pick the good version →
   *View file* → copy its content into a new edit (step 1), or locally:
   ```bash
   git checkout <good-commit> -- public/config/relax.json
   ```
   then commit and open a PR.

## Publishing without rebuilding the JavaScript

Vite copies `public/` verbatim; JSON is fetched at runtime, never bundled. The
deploy workflow still runs `npm run build` (it is one pipeline), but a
config-only change produces a byte-identical JS bundle (verified: same file
name and SHA-256 before and after editing `relax.json`), and editing
`config/relax.json` inside an already built `dist/` changes the game with no
build at all (verified in a browser). A separate config-only workflow was
therefore not needed.

*Not yet verified:* a live edit → deploy → rollback cycle on GitHub Pages, and the actual
CDN propagation delay ([PROJECT_STATUS.md](PROJECT_STATUS.md#open-issues-and-limitations)).
Relax and Hardcore are experimental; Classic is the accepted baseline
([PT-004](PLAYTESTS.md#pt-004--remote-config-v030), D-P6/D-P7 in [DECISIONS.md](DECISIONS.md)).
