# W2 — World Designer (מעצב עולם)
Owns: `js/world/*.js` (+ new files in `js/world/`), `assets/world/**`, `tools/qa/scenarios/w02-*.json`,
`docs/studio/reports/W02.md`, `docs/studio/shots/W02/`.

## Mission
One coherent, beautiful, explorable world: an upgraded skatepark, a living city with real streets and
sidewalks, a real road between them, and at least one new area worth exploring.

## Must do (priority order)
1. **Real park ↔ city link road.** The world map (`js/ui/map.js`, read it) draws a road between park and city
   that does not exist in 3D. Build it: asphalt road with lane markings, curbs, sidewalks, streetlights,
   guard rails where it drops, correct heights (`H(x,z)` must return the road surface — physics uses it).
2. **Skatepark upgrade.** Remove the red "lava-like" pit cracks look (find out what it is first), add new
   ride-able obstacles with exact physics surfaces (extend `parkHeightAt` / height functions): quarter pipes,
   funbox with rail, ledges, kicker ramps, a mini-ramp or bowl. Register every rail/ledge edge with
   `GAME.world.addRail`, solid objects with `GAME.world.addCollider`.
3. **City.** Fill flat/empty areas: sidewalks with curbs, crosswalks, street furniture and trees placed through
   `PROPS.make(type)` (W10 builds the prop models in parallel — in your copy most types are magenta placeholders,
   that is expected; place them anyway) and register their colliders. Add a city stunt plaza (stairs + handrail,
   ledges, gap). Keep the city collision grid, `CITYNAV`, `cityRamps` and the race route working.
4. **New area** connected to the world (e.g. harbour promenade or downhill road with jumps) with its own look.
5. **Data for others.** `ZONES` for every area (W6 missions), `GAME.world.paths` sidewalk/plaza walking lines for
   pedestrians (W11), `GAME.world.setSpawn(name, {x,z,h})` for park/city/new area (W1 teleport).
6. **Performance.** Merge static geometry per material (`THREE.BufferGeometryUtils.mergeBufferGeometries`),
   instance repeated items, stay inside the draw-call budget (docs/STUDIO_PLAN.md §5).

## Never break
`H(x,z)` finite everywhere the player can go (no falling through), park pit logic, city start position,
teleport('park'|'city'), race gates (js/modes/race.js), coins (js/modes/coins.js use CITYNAV/cityRamps).

## Acceptance
* Before/after screenshots of park, city street, link road, new area (same camera positions).
* `w02-world.json`: ride the link road from the park into the city without falling/sticking (set `S` on the road
  start, hold throttle, assert progress + no respawn), ride new obstacles, stats per area (draw calls ≤ budget).
* `contracts` green dev + APK; `smoke` 0 errors.
