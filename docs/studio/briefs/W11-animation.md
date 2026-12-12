# W11 — AAA Animation Director (מנהל אנימציה בכיר)
Owns: `js/anim/*.js` (+ new files there), `docs/anim/**`, `tools/qa/scenarios/w11-*.json`,
`docs/studio/reports/W11.md`, `docs/studio/shots/W11/`.

## Mission
Make every movement in the game realistic, smooth and professional: a rider and a scooter that really look like
they ride, jump, turn and perform tricks in a professional 3D world. Static poses or pose swaps are NOT enough —
continuous, physically plausible motion is required.

## Known starting point
* The rigged GLB rider renders in **T-pose**: its SkinnedMesh materials have `skinning = false`, so the shader
  ignores the bones (console: "SkinnedMesh with material.skinning set to false"). All bone rotations in
  `rider-anim.js` therefore never showed and are unvalidated. Fix it first (set `skinning = true`, clone materials
  shared with static meshes, `needsUpdate = true`), then rebuild the animation on a verified rig.
* Bones: Root, Hips, Spine, Chest, Neck, Head, Shoulder.L/R, Elbow.L/R, Wrist.L/R, Hip.L/R, Knee.L/R, Ankle.L/R,
  Foot.L/R (`RIDER.bones`). The scooter GLB has no wheel/bar pivots yet (W3 adds `userData.parts/anchors` in parallel;
  until then derive anchors from the scooter's bounding box — keep both paths).

## Must do
1. **Rider** — natural riding stance (front/back foot on the deck, knees soft), hands gripping the bars (two-bone IK
   to `anchors.gripL/gripR`), feet planted on the deck (IK to `footF/footR`), body lean into turns, posture for
   acceleration (forward) and braking (back, arms bracing), jump (crouch → extend → tuck), landing absorption
   ∝ impact, crash/fall (procedural fall + slide) and get-up recovery when `S.crash` ends, stance switch transition.
2. **Scooter** — wheel spin from speed and the real wheel radius, bars steering from `S.st`, suspension compression
   (landings `S.susp`/impact, bumps), lean in turns, jump/landing squash, rider and scooter moving as one.
3. **Stunts** — every id in `TRICKS.ids` (W1 implements detection in parallel; drive your tests by setting
   `TRICKS.active` / emitting events from QA evals): tailwhip (deck around the stem, legs tuck), barspin (bars spin,
   hands release + re-catch), superman, no-hander, one-hander, spins, back/front flips (tuck), wheelie/manual/nose
   manual balance, grind/boardslide stance; smooth entry/exit and natural transitions between tricks.
4. **World** — pedestrians from `CHARACTERS.create` walking along `GAME.world.paths` (W2 adds paths in parallel;
   derive sidewalk loops yourself as a fallback) with walk cycles (arm swing, foot plant, stride ∝ speed), idles,
   reactions to the player (look at, step aside), distance culling/LOD; ambient motion (flags, birds, swaying trees …).
5. **System** (`anim-core.js`) — blend tree / parametric blending (speed, steer, accel, brake, air, impact), additive
   layers, a state machine with cross-fades (ride, air, land, crash, getup, trick:*), spring-damper smoothing of every
   parameter (no pops), two-bone IK, speed sync, physics sync (read `S`, never write it).
6. **Quality checks** — inspect skeleton + bone axes (document in `docs/anim/RIG.md`), measure hand↔grip and
   foot↔deck distances in world space during riding (assert < 3 cm), frame-sequence captures (several consecutive
   shots) of turning, braking, jump/land, crash/get-up, each trick; before/after screenshots.

## Rules
Keep the existing models when they are fine; don't break physics; coordinate with W3 (parts/anchors, characters)
and W10 (rider.glb may be re-exported, bone names stay); Android: no per-frame allocations, measure the per-frame
cost of your hooks (`performance.now()`), target ≤ 0.6 ms on desktop headless. No animation that isn't wired into
the game.

## Acceptance
`w11-anim.json` (+ more): skinning warning gone; hand/foot distance asserts; sequences for ride/turn/brake/jump/land/
crash/get-up and all tricks; pedestrians walking; `contracts` green dev + APK; `smoke` 0 errors.
