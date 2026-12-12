# W3 — 3D Model Artist (אמן מודלים תלת־ממדיים)
Owns: `js/models/*.js` (+ new files in `js/models/`), `assets/models/**`, `img/shop-*.png`,
`tools/qa/scenarios/w03-*.json`, `docs/studio/reports/W03.md`, `docs/studio/shots/W03/`.

## Mission
Hero assets the player looks at all the time: the scooters, the rider's look, NPC characters.

## Must do (priority order)
1. **Five distinct, high-quality scooters** for the catalog ids W7 uses: `classic` (CITY RIDER — the current GLB),
   `blaze` (BLAZE X, sporty), `volt` (VOLT, urban commuter), `atlas` (ATLAS, off-road: fat tyres, dual suspension),
   `phantom` (PHANTOM, premium carbon + LEDs). Real geometry, not recolours: tyres with tread/sidewall
   (Lathe), hubs/spokes or discs, brake discs + calipers, fork/suspension springs, stem clamp, folding joint,
   bars with grips + levers + display, head/tail lights (emissive), deck with grip-tape texture, kickstand.
   Budget per scooter ≤ 25k triangles and ≤ 12 draw calls (merge static parts per material).
2. **Part hierarchy contract** on every scooter root (W11 animates it, W5/W6 preview it):
   `userData.parts = {deck, steer, bar, wheelF, wheelR, forkF?, suspF?, suspR?}` — `steer` pivots on the stem axis,
   wheels spin about their local X axle at their centre; `userData.anchors = {gripL, gripR, footF, footR}`
   (Object3D markers where hands/feet go); `userData.wheelRadius`. Faces +Z, ground at y = 0 in B space.
3. **Classic GLB**: keep its look but give it the same contract (split wheels/steer into pivots at load from the
   node list, or rebuild it procedurally at equal or better quality). Do not edit `models/*.glb` (W10 optimises them).
4. `SCOOTERS.equip(id)` swaps the player's scooter (fallback scooter `SB` stays as safety net),
   `SCOOTERS.build(id)` gives independent copies for the shop preview and NPC racers.
5. **Rider look**: better integrated helmet, outfit colours via `RIDER.setOutfit`, material quality (skin,
   cloth roughness, no plastic look). Never change bone names/hierarchy (W11 animates them).
6. **Characters**: improve `CHARACTERS.create` (varied height/build/hair/clothes/accessories, ≤ 1.5k tris each,
   shared geometry/materials) keeping the joint names; `RIDER.createNPC()` low-poly rider for AI/ghost racers.

## Acceptance
* `w03-models.json`: equip every id → close-up screenshot (place the camera by eval), assert parts/anchors exist
  for every id, triangle/draw-call counts per scooter in the report; shop preview build works.
* Before/after close-ups of scooter + rider. `contracts` green dev + APK; `smoke` 0 errors.
