# W1 — Gameplay Developer (מפתח גיימפליי)
Owns: `js/gameplay/physics.js`, `js/gameplay/tricks.js`, `js/gameplay/respawn.js`, `docs/studio/CONTROLS.md`,
`tools/qa/scenarios/w01-*.json`, `docs/studio/reports/W01.md`, `docs/studio/shots/W01/`.

## Mission
Make riding the scooter feel great, readable and realistic: acceleration, braking, steering, slopes, jumps,
landings, tricks, grinds and collisions — without breaking races, coins, teleport, map or save data.

## Must do (priority order)
1. **Riding feel.** Per-mode acceleration curves (ECO/SPORT/RACE), `GAME.vehicle` stats fully applied
   (`topSpeed` km/h bonus, `accel`, `handling`, `jump`, `spin` multipliers; defaults must reproduce today's feel),
   progressive braking (hold = stronger), rolling resistance, speed-sensitive steering with carving, slope
   acceleration/deceleration, no jitter on bumps/curbs, smooth speed cap. Expose for animation (W11) on `S`:
   `S.acc` (0..1 throttle load), `S.brk` (0..1 brake), `S.susp` (0..1 suspension compression, impulse on landings/bumps,
   decays), `S.wob` (landing wobble 0..1), `S.grind` (null or rail id), `S.manual` (bool). Document them in physics.js header.
2. **Jumps & landings.** Jump height from `GAME.vehicle.jump`; landing quality from the angle between the scooter
   and the ground normal + vertical speed: `perfect` / `clean` / `sloppy` (speed loss + wobble) / bail. Be fair
   (v2.9 bails too easily on ramps), emit `land` with an extra `quality` field.
3. **Tricks (tricks.js).** Implement the `TRICKS` contract exactly (ids, `TRICKS.active`, events). Input: air L/R =
   spin (existing), air brake = backflip (existing), new **TRICK button `k.x`**: design a clear mapping, e.g.
   tap = tailwhip, TRICK+throttle = barspin, TRICK+no-hands = superman, double-tap = double whip; nohander/onehander
   from the existing buttons; ground: wheelie (existing `k.w`), manual (wheelie at low speed), nose manual (brake+wheelie).
   Air tricks need real time to rotate (`dur`) — landing mid-rotation = bail. Write `docs/studio/CONTROLS.md` (EN+HE).
4. **Grinds.** Snap onto rails/ledges from `GAME.world.rails` when the rider lands/rides onto one roughly aligned;
   balance, speed loss, `grind:start/end`, trick id `grind`/`boardslide`. W2 registers rails in parallel — test with
   your own temporary rail via `GAME.world.addRail(...)` in a QA eval.
5. **Collisions.** Respect `GAME.world.colliders` (circle/box with `top` height; ride over if `top - S.y <= step`),
   slide along, bail only on hard impacts. Use a spatial hash (there will be hundreds of colliders). Keep v2.9
   collisions (city grid `cityBlockedAt`, park walls, `trees`, `envTrees`).
6. **Respawn/teleport.** Use `GAME.world.spawns` when present, better stuck detection, never spawn inside objects.
7. Physics never pays cash and never shows trick text (Phase 0 moved that to W6) — keep it that way.

## Acceptance (measured, in your report)
* `contracts` scenario green in dev + APK mode; `smoke` 0 errors.
* `tools/qa/scenarios/w01-physics.json`: top speed per mode (numbers), stopping distance from 30 km/h,
  jump apex height, a 360 landed (`land` spin 360), tailwhip via `k.x` (`trick` event id `tailwhip`),
  a grind on a test rail (`grind:start/end`), a collider blocking the path, a sloppy vs perfect landing.
* Race (`RACE.start()` in the city) still completes a gate; coins still collect.
