# E-Scooter Park 3.0 — Studio Plan (11 workers + 1 Head Director)

> סטודיו פיתוח: 11 עובדים עצמאיים + בוס אחד (Head Director). כל עובד אחראי על קבצים משלו,
> עובד בעותק מבודד של הפרויקט, בודק את העבודה שלו בכלי ה-QA, והבוס בודק, מחזיר לתיקון ומשלב.

The game is the real E-Scooter Park v2.9 (Android WebView + Three.js r128), restructured in Phase 0
into owned modules. Nothing is rewritten from scratch: every worker upgrades the existing game.

## 1. Team and file ownership

| # | Role | Owns (only these files may be edited) |
|---|------|----------------------------------------|
| W1 | Gameplay Developer | `js/gameplay/physics.js`, `js/gameplay/tricks.js`, `js/gameplay/respawn.js`, `docs/studio/CONTROLS.md` |
| W2 | World Designer | `js/world/*.js` (+ new files in `js/world/`), `assets/world/**` |
| W3 | 3D Model Artist | `js/models/*.js` (+ new files in `js/models/`), `assets/models/**`, `img/shop-*.png` |
| W4 | Graphics & Rendering | `js/core/render.js`, `js/core/loop.js`, `js/gameplay/camera.js`, `js/lib/three-extras/**` |
| W5 | UI/UX Designer | `index.html` (outside other workers' blocks), `css/**`, `js/ui/**`, `js/gameplay/input.js`, `img/**` (except shop scooter renders), `assets/ui/**`, `assets/fonts/**` |
| W6 | Game Modes Developer | `js/modes/*.js` (+ new files in `js/modes/`), `css/modes.css` (new) |
| W7 | Progression Developer | `js/progression/*.js` (+ new files there) |
| W8 | Audio & Effects | `js/audio/*.js`, `js/fx/*.js` (+ new files there), `assets/audio/**` |
| W9 | AAA Graphics Artist & Visual Director | `js/assets/materials.js`, `js/art/*.js` (+ new files there), `assets/textures/**`, `docs/art/**` |
| W10 | Senior 3D Model Architect & Asset Inspector | `js/assets/gltf-lite.js`, `js/assets/props-lib.js`, `js/props/**` (new), `models/*.glb`, `tools/models/**`, `docs/models/**` |
| W11 | AAA Animation Director | `js/anim/*.js` (+ new files there), `docs/anim/**` |
| HD | Head Director (boss) | `js/core/engine.js`, `tools/build_apk.py`, `tools/qa/run.mjs`, `tools/qa/scenarios/smoke.json`, `tools/qa/scenarios/contracts.json`, `android/**`, `docs/STUDIO_PLAN.md`, integration |

Every worker also owns `docs/studio/reports/Wnn.md` (its report), `docs/studio/shots/Wnn/**`
(max 4 before/after screenshots) and `tools/qa/scenarios/wnn-*.json` (its own QA scenarios).

**index.html** — script/stylesheet tags are grouped in marked blocks (`<!-- [W11 anim] --> … <!-- [/W11 anim] -->`).
A worker may add/remove/reorder lines only inside its own block(s). New DOM is created from JS or requested from W5.

If you need a change in a file you do not own: do NOT edit it. Write the exact request
(file, function, what and why) under **REQUESTS** in your report; the Head Director routes it.
Edits outside your files are discarded at integration.

## 2. How the game is put together

* Classic `<script>` files, no bundler, shared globals. Load order = `index.html` blocks:
  engine → render (W4) → materials (W9) → loader/props (W10) → bundled GLBs → world (W2) → models (W3)
  → input (W5) → gameplay (W1) → camera (W4) → anim (W11) → progression (W7) → modes (W6)
  → audio/fx (W8) → lookdev (W9) → ui (W5) → loop.
* Main loop (`js/core/loop.js`): fixed 60 Hz `prestep` hooks → `step(dt)` (W1 physics) → `step` hooks;
  once per rendered frame: `frame` hooks → `RENDER.render()`. Physics is frozen in `GAME.state === 'pause'`.
* Frame hook order (lower runs first): rider anim 10 · scooter rig 20 · camera 40 · hud 70 · minimap 75 ·
  audio 80 · sun/sky follow 90 · progression autosave 95. Pick free numbers near your neighbours.
* Android build: the WebView loads `file:///android_asset/www/index.html`. `fetch`/XHR of local files is
  blocked there, so `tools/build_apk.py` base64-bundles `models/*.glb` (→ `window.GLB_MODELS`) and every file under
  `assets/` (→ `window.ASSET_DATA`). Load GLBs only with `loadGLB(url)` and every other file only with
  `GAME.assets.url(path)` / `GAME.assets.texture(path)` / `GAME.assets.arrayBuffer(path)`.
  Never use `fetch`, `XMLHttpRequest`, `new Image().src = 'assets/…'` or CSS `url(assets/…)` directly.
  `loadGLB(url)` can load each bundled GLB **once** — clone the result for more copies.
* Generated textures (canvas) are fine and cheap to ship. Prefer them to big image files.

## 3. Contracts (stable APIs between workers)

### 3.1 Global state
* `S` (W1) player state: `x y z` position, `h` heading (rad, 0 = +Z), `v` speed (m/s), `vy` vertical speed,
  `air` (truthy while airborne), `spin` (yaw in air, rad), `pit` (pitch in air, rad), `gp` (ground pitch), `lean` (roll),
  `st` (smoothed steer −1…1), `wh` (wheelie lift 0….5), `whT` (current wheelie time), `boost`, `crash` (seconds left, 0 = riding),
  `cz` (crash roll), `hand` (no/one-hand used in air), `mode` (0 ECO, 1 SPORT, 2 RACE), `lvl`, `cash`, `own`, `eq`.
  Only W1 writes `S` (W7 writes `cash/own/eq/lvl` via its own functions, respawn/teleport via W1's respawn.js).
* `k` (W5) input keys: `t` throttle, `b` brake, `l`/`r` steer, `j` jump, `w` wheelie/boost, `nh` no-hands,
  `oh` one-hand, `x` TRICK (new). `GAME.input.analog = {steer, throttle}` optional.

### 3.2 GAME (js/core/engine.js)
`GAME.on/once/off/emit`, `GAME.hook(name, fn, order)/unhook/run`, `GAME.state` + `setState`, `GAME.settings` + `GAME.set(key, v)`
(keys: quality, sfx, music, muted, sensitivity, controlsScale, controlsOpacity, lang, showFps, cameraShake, vibration),
`GAME.assets.*`, `GAME.loading.start/done/progress`, `GAME.world` (colliders, rails, paths, spawns + add* helpers),
`GAME.look` + `GAME.setLook(partial)` (exposure, sun/hemi colours+intensities, fog colour/near/far, envIntensity).

### 3.3 Events (payloads)
| event | emitted by | payload |
|---|---|---|
| `takeoff` / `jump` | W1 | `{speed, vy}` |
| `land` | W1 | `{spin (deg), flips, clean, impact, hands, manual}` |
| `crash` | W1 | `{impact, speed, reason?}` |
| `collide` | W1 | `{impact}` |
| `wheelie` | W1 | `{time}` (wheelie ended) |
| `trick:start` / `trick` / `trick:fail` / `combo:end` | W1 | see `js/gameplay/tricks.js` |
| `grind:start` / `grind:end` | W1 | `{rail, time}` |
| `respawn` | W1 | `{reason, x, z}` |
| `score` | W6 | `{points, total, combo, multiplier, label}` |
| `reward` | W6 (and any mode) | `{cash, xp, reason}` → **W7 is the only module that changes cash/XP** |
| `coin` | W6 | `{value, combo, x, y, z}` |
| `race:countdown/start/gate/lap/finish` | W6 | `race:finish {time, best, reward, newBest, bestLap, medal?}` |
| `mode:start` / `mode:end` / `mission:progress` | W6 | `{id, ...}` / `{id, result, medal, reward}` / `{id, value, target}` |
| `cash` / `purchase` / `equip` / `upgrade` / `levelup` / `achievement` | W7 | `{delta,total,reason}` / `{id}` / `{id}` / `{id, part, level}` / `{level}` / `{id, name}` |
| `zone:enter` / `zone:leave` | W2 | `{id}` |
| `world:park-ready` / `world:city-ready` | W2 | — |
| `scooter:ready` / `rider:ready` | W3 | `{model}` / `{model, bones}` |
| `rider:switch` | W11 | `{stance}` |
| `quality` | W4 | `{quality}` |
| `look` | HD/W9 | `GAME.look` |
| `game:start`, `ui:menu`, `ui:resume`, `ui:pause`, `ui:shop`, `ui:mode` | W5 | — |
| `settings`, `state`, `loading` | engine | `{key,value}` / `{state, prev}` / progress |

### 3.4 Module APIs
* **W1** `TRICKS.ids`, `TRICKS.active = {id, t, dur, dir, count}` (see tricks.js), `teleport(dest)`, `respawn(msg)`,
  `GAME.vehicle = {topSpeed, accel, handling, jump, spin}` is read by physics (set by W7).
* **W2** `ZONES.add/list/get`, `H(x,z)` ground height (park/city/terrain), `parkHeightAt`, `cityHeightAt`, `cityBlockedAt`,
  `CITYNAV`, `cityRamps`, writes `GAME.world.colliders/rails/paths/spawns` for everything it places.
* **W3** `SCOOTERS.build(id)` / `SCOOTERS.equip(id)` / `SCOOTERS.current`; every scooter root has
  `userData.parts = {deck, steer, bar, wheelF, wheelR, forkF?, suspF?, suspR?}`,
  `userData.anchors = {gripL, gripR, footF, footR}` (Object3D markers) and `userData.wheelRadius`.
  `RIDER.ready/model/bones/legacy/helmet/setOutfit/createNPC`, `CHARACTERS.create(opts)` (joint names = rider bone names).
* **W4** globals `rn sc cam sun hemi`, `RENDER.setQuality('low'|'medium'|'high')`, `RENDER.quality`, `RENDER.envMap`
  (PMREM environment for PBR reflections), camera globals `cameraYaw/cameraPitch`; applies `GAME.look`.
* **W5** `pop(text, ms)` toast, `openShop()`, `openWorldMap()`, `UI.*` screens, every `k` key has a touch button.
* **W6** `SCORE`, `MODES.list/start/abort/active`, `RACE.start/reset/state`, `coinList`.
* **W7** `PROG` (see progression.js): catalog with ≥ 5 scooters, upgrades, XP/levels, achievements, save/load.
* **W8** `AUDIO` (volume from settings, resumes on user gesture), `FX.burst(type, pos, opts)`, `FX.shake(amount, seconds)`.
* **W9** `MATS.get(name)` PBR material library, `LOOKDEV` (applies the art direction to the loaded park/city), `GAME.setLook`.
* **W10** `loadGLB(url)`, `PROPS.register/make/instance/types/footprint` (props come with LODs + collider footprints).
* **W11** `ANIM` (state, blend parameters), rider/scooter/stunt/world animation — visual only, never writes `S`.

## 4. Non-negotiable rules
1. Upgrade the real game. No dummy/demo projects, no replacing systems with empty shells.
2. Never delete or replace a model/asset before checking where it is used (`grep` the code, run the game).
   Replace safely, keep a fallback, verify every system still works.
3. Keep every working v2.9 feature working: riding, ramps, park, city, race, coins, shop, crates, tuning,
   world map, teleport, mode switch, stance switch, no-hands/one-hand, save data (`localStorage.g`, `bestRace`).
4. No colour-only "upgrades". Improvements must be visible in geometry, materials, lighting, motion, feel or UX.
5. Never present something as working if it isn't. Report honestly: done / partial / not done.
6. Test after every significant change (dev mode AND APK mode, see §6). Look at your screenshots.
7. Android first: performance budgets in §5 are hard limits.
8. Workers do not run `git commit/push/checkout/reset/stash/rebase`. Leave changes in the working tree.
9. No network downloads of assets except from npm/PyPI packages with a permissive licence (CC0/MIT/OFL) —
   note the licence in your report. No trademarks/brands or copies of other games' content.

## 5. Android performance budgets (target: mid-range 2021 phone, Adreno 610 class, 1600×720)
* 60 fps target on high, ≥ 30 fps worst case on low. Dynamic resolution stays on.
* Draw calls: ≤ 160 in the park, ≤ 200 in the city (v2.9: 117 / 176). Triangles in view ≤ 450k (v2.9: 253k / 448k).
* JS heap ≤ 300 MB in APK mode (v2.9: 157 MB). APK ≤ 80 MB (v2.9: 24 MB). New textures ≤ 1024² (2048² only for hero assets).
* No per-frame allocations in hot loops (reuse vectors), no per-frame `traverse` of big scenes, pooled particles.
* Shadows: 2048 high / 1024 medium / off or 512 low.

## 6. QA procedure (every worker, every significant change)
```bash
export NODE_PATH=/usr/local/lib/node_modules_global
SCR=<your scratch dir>
# dev mode (HTTP)
node tools/qa/run.mjs --scenario smoke --out $SCR/qa/smoke-dev
node tools/qa/run.mjs --scenario contracts --out $SCR/qa/contracts      # must stay 100% green
# APK mode (exactly what the phone loads: bundled assets over file://)
python3 tools/build_apk.py --stage-only $SCR/stage
node tools/qa/run.mjs --scenario smoke --root $SCR/stage --file --out $SCR/qa/smoke-apk
# your own scenarios
node tools/qa/run.mjs --scenario tools/qa/scenarios/w11-anim.json --out $SCR/qa/w11
```
* Only 2 harness runs execute at a time on this machine (shared slot lock) — runs queue automatically.
* Read `report.json`: page errors, console errors, failed asserts, `stats` (draw calls, triangles, heap).
* Open the screenshots and judge them like a player would. Compare with `docs/studio/shots/baseline/`.
* Headless Chromium uses software WebGL (~8 fps): judge visuals/behaviour there, not fps.

## 7. Report (docs/studio/reports/Wnn.md)
Sections: **Summary** · **Changes** (file → what) · **How it was tested** (commands, results: asserts, errors,
draw calls/triangles before→after) · **Before/after** (screenshot paths) · **Self-rating 1–10 per area** ·
**Known issues / not done** · **REQUESTS** (changes needed in other workers' files).

## 8. Head Director review checklist (each stage)
Does the game really look better? Are the models good? Is the graphics professional? Does the gameplay work?
Bugs? Unfinished areas? Anything redundant to replace? Does it run well on a phone (budgets)? Does the contracts
scenario stay green in dev and APK mode? Unsatisfactory work is returned with exact fix instructions.

## 9. Stages
1. Scan (done) → 2. Phase 0 modular split + contracts (done) → 3. Wave 1: 11 workers in parallel, each in an
isolated git worktree → 4. Director QA + return-for-fix → 5. Integration (merge worktrees, resolve REQUESTS)
→ 6. Full playtest (ride, race, tricks, shop, touch controls, performance) → 7. Extra improvement round
→ signed APK v3.0 + final report with per-worker results and the Director's quality score.
