# Director QA log (Head Director reviews)

Each entry: what was reviewed, how, verdict, and what was sent back. Tests are run by the Director, independently of the
worker's own runs, with `tools/qa/run.mjs` (Playwright Chromium + SwiftShader) in dev (http) and APK (file://, bundled) mode.

## 2026-12-13 · W1 Gameplay + W10 Model Architect (merged together, disjoint files)

**Code review W1** (`physics.js`, `tricks.js`, `respawn.js`): spatial-hash colliders/rails without per-step allocation,
landing severity (rotation error, impact normal to slope, attitude, hands, mid-trick → bail), coyote + buffered jump,
progressive brake, analog input, grinds with balance, wobble/suspension fields for animation, safe-position respawn ring
buffer and "never spawn inside objects". Contract kept: `S` fields, `land`/`crash`/`wheelie` events, `TRICKS.ids/active`.
Minor: a 2-element array per physics step (`f`) — acceptable (v2.9 did the same), left as is.

**Code/asset review W10**: loader v3 sets `material.skinning` for skinned meshes (rider no longer in T-pose), 87 texture
warnings and 3680 skinned-shadow warnings gone; GLBs 38.3 → 20.8 MB with identical node/material/texture/joint names
(`tools/models/diffnames.mjs`); 32 procedural prop types with 2 LODs, instancing and collider footprints; `PROPS.collider`
returns the W1 collider format. WIP feedback (STOP sign half dark, boxy cars) was fixed before hand-in.

**Director test run on merged main** (W1 + W10):

| Scenario | Dev | APK |
|---|---|---|
| smoke | 9 shots, 0 errors, 0 console errors | 9 shots, 0 errors, 0 console errors |
| contracts | 19/19 | 19/19 |
| playtest (ride, steer, jump, brake, city, race, shop, map, crash) | 10/10 | — |
| w01-physics | 24/24 | — |
| w01-ride | 2/2 | — |
| w10-loader | 5/5 | — |
| w10-props | 4/4 | — |

Verdict: **accepted and merged**.

## WIP reviews sent back (before hand-in)

* W3: all designs rendered identical; real-world brand "TIER" on the stem → must be replaced by the game's own wordmark.
* W11: a scooter part stayed on the ground during tailwhip; rider crouched too low with hands at head height.
* W10: STOP sign half dark; cars boxy (fixed, see above).
* W4: sky washed-out white; city camera inside/behind buildings.
