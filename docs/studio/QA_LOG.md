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

## 2026-12-13 · W11 Animation, W3 Models (P1–P2), W9 Visual Director, W7 Progression

* **W11** accepted and merged: rider no longer in T-pose; natural stance with hands/feet IK-planted (asserted < 3 cm with
  W1's real physics), lean/accel/brake/air/landing blend, crash + get-up, 13-trick layer driven by `TRICKS.active`,
  pedestrians + birds, ~0.6 ms/frame for all animation hooks. Director run on merged main: smoke 0 errors, contracts
  19/19, playtest 10/10, `director-anim` 2/2 (helmet origin 11 cm above the head joint → sent to W3-cont to check).
* **W3** (scooters) accepted and merged for P1–P2: five visibly different scooters, part contract, ESP wordmark instead of
  the real-world brand. P3 rider look / P4 characters not done → **W3 continuation** started (also: verify rebrand on
  W10's re-encoded GLB, replace a stock-photo reflector texture, tyre double-split check vs W11, darker paint per W9).
* **W9** accepted and merged: 17 procedural PBR recipes, park 56 + city 99 materials upgraded, lava-crack cliff → rock,
  warm art direction. Its contracts 18/19 was a harness timing issue → Director made the landing check
  time-robust (`waitFor` instead of a fixed 1.5 s).
* **W7** accepted and merged: lossless v2.9 save migration (tested with a real v2.9 save), catalog, upgrades driving
  `GAME.vehicle`, XP/levels, 29 achievements; `w07-progression` 21/21 dev + APK.

## 2026-12-13 · W4 Rendering — RETURNED FOR FIXES

Good: quality tiers, dynamic resolution, texel-snapped shadows, no work while hidden, park 111 / city ~160 draw calls.
Returned because: (1) the sky became a pale grey overcast — a visual regression against v2.9's blue sky; (2) in the
city a lamp arm covers a third of the screen and the camera is cramped under decks; (3) `sc.environment` was disabled
on software GL to pass a timing test — QA must render what phones render (the test itself was fixed instead).
