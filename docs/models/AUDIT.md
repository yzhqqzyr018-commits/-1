# Model audit — E-Scooter Park 3.0 (W10)

Scale 1–10 (10 = AAA). Columns: **Geo** geometry quality, **Real** realism/proportion, **Mat** materials, **Fit** world/style fit,
**Vis** visual result in game, **Perf** cost on Android. Verdict = keep / improve / replace.
Numbers measured with `node tools/models/inspect.mjs` (before = v2.9 files, after = this branch).
"Used" was checked with grep over `game/www/js` before any change: nothing was deleted.

## 1. Bundled GLB files

| File | Used by | Before | After | Verdict |
|---|---|---|---|---|
| `models/rider.glb` | `js/models/rider.js` (`loadGLB('models/rider.glb')`, player + shop preview), bones driven by W11 | 10.93 MB, 166 683 verts / 55 561 tris, 20 prims, 20 tex 768² JPEG | 2.65 MB, **31 070 verts** (same 55 561 tris, fully indexed), 20 joints/IBM/weights identical, small eye/teeth/tongue maps 256² | keep + optimised |
| `models/scooter.glb` | `js/models/scooter.js` (the "classic" scooter; W3 splits it by node names) | 3.45 MB, 70 580 verts / 83 323 tris, 4000² and 3000² PNG textures (≈ 190 MB decoded on GPU) | 2.13 MB, **47 292 verts / 48 489 tris**, textures ≤ 1024² (gauge 2048²) | keep + optimised |
| `models/city.glb` | `js/world/city.js` (`CITY_FILE`), merged per material into 100 meshes | 15.20 MB, 334 506 verts / 207 499 tris, 103 PNG textures | 14.15 MB (indices → Uint16), geometry untouched | keep (see §1.3) |
| `models/smart-park.glb` | `js/world/park.js` (`PARK_FILE`) skatepark + S-Mart, also the source of the walkable height grid | 8.67 MB, 15 755 verts / 8 956 tris, 57 × 512² opaque PNG (8.2 MB) | 1.91 MB (opaque textures → JPEG q86) | keep + optimised |
| APK payload of the 4 GLBs | `tools/build_apk.py` base64 → `GLB_MODELS` | 38.25 MB raw (≈ 51 MB base64) | **20.84 MB raw** (≈ 27.8 MB base64) | — |

### 1.1 rider.glb — rating Geo 7 · Real 7 · Mat 5 · Fit 7 · Vis 7 · Perf 4 → 7
Auto-rigged humanoid (Mixamo/Reallusion "Std_*" materials: head, body, arms, legs, nails, teeth, eyes, cornea, lashes, tear line,
Henley shirt, jeans, slip-ons). Good proportions and a clean 20-bone skeleton. Weaknesses: everything is `doubleSided` + rough 0.8
(no skin shading), eye/teeth/tearline each get a 768² texture for a 64² image, the mesh was exported un-indexed (3 verts per
triangle), and v2.9 rendered it in **T-pose because `skinning` was never enabled on the materials** (r128 needs it) — fixed in the loader.
Action: weld + index (-81 % verts, -76 % file), skinning flag in loader, small-map downscale. Not replaced: no better rigged body exists
in the repo and a replacement would break W11's bone names.

### 1.2 scooter.glb — Geo 8 · Real 8 · Mat 7 · Fit 8 · Vis 8 · Perf 5 → 8
36 nodes / 40 primitives, clearcoat PBR (Shiny Black, Blue frame, Gauge emissive, blinkers, reflectors, QR plate). Hero asset. Problems:
`Bolt.005` 25 160 tris and `Bolt.002` 9 256 tris and `Bolt` 4 335 tris are screw/bolt heads modelled with tens of thousands of
triangles (46 % of the whole scooter, invisible at game distance); 4000² PNG textures for a 2 mm sticker. After: bolts 1 508 / 1 110 / 1 299
tris (same silhouette in identical-viewpoint shots), textures ≤ 1024². Node names and hierarchy unchanged.

### 1.3 city.glb — Geo 6 · Real 6 · Mat 5 · Fit 6 · Vis 6 · Perf 5 → keep, improve at the world level
100 meshes merged per material (buildings, road, palms, scaffolding, signs, fences …), 207 k tris; 17 meshes < 100 tris (props:
manhole, vent, road arrows). No NORMAL attribute in any primitive (loader builds smooth normals) — welding/quantising would change
the lighting, so geometry is left alone; only index width was reduced. Two meshes (`city_material_037`, `_036`, 48 k tris) carry
25 % of the triangles → candidates for W2 to LOD/cull by distance. Foliage (`material_041_68`, BLEND palms/trees) now cutout via
alphaTest (correct depth + shadows). Textures are 64–256² PNG → readable but soft; upgrading needs W9 PBR sets.
Sparse props inside it (street lamps, signs) are weaker than the new `PROPS` equivalents → see §3 swap list.

### 1.4 smart-park.glb — Geo 6 · Real 6 · Mat 5 · Fit 8 · Vis 7 · Perf 9 → keep
59 meshes, only 8.9 k tris (cheap), 57 textures 512²/256² (ramp wood/concrete/metal, S-Mart signage). Textures were uncompressed PNG
without alpha → JPEG (8.2 MB → 1.2 MB). Leaves/tree-backdrop planes are flat cards (low realism but far away).

## 2. Procedural / code models

| Model | File | Geo | Real | Mat | Fit | Vis | Perf | Verdict |
|---|---|---|---|---|---|---|---|---|
| Fallback scooter (`SCOOTERS` built-ins: rb() extrudes, wheels) | `js/models/scooter.js` | 6 | 5 | 5 | 6 | 6 | 8 | keep (W3) |
| Fallback rider (`Legacy_Rider_Fallback`) | `js/models/rider.js` | 3 | 3 | 4 | 4 | 3 | 9 | keep as fallback only (hidden when GLB loads) |
| NPC pedestrian/spectator (`CHARACTERS`) | `js/models/characters.js` | 4 | 4 | 4 | 5 | 4 | 8 | improve (W3) |
| Ramps (extruded parabola + steel lip) | `js/world/legacy-props.js` | 6 | 6 | 5 | 7 | 6 | 9 | keep; improve W9 textures |
| Trees (cylinder trunk + 3 icosa blobs, 90 instanced) | `js/world/legacy-props.js` | 4 | 3 | 4 | 5 | 4 | 9 | **replace** → `PROPS tree_broadleaf` (§3) |
| Lamps (cylinder + box arm + box head) | `js/world/legacy-props.js` | 3 | 3 | 4 | 4 | 3 | 9 | **replace** → `PROPS streetlight` |
| Grind rails (cylinder + 2 legs) | `js/world/legacy-props.js` | 3 | 4 | 4 | 5 | 4 | 9 | **replace** → `PROPS rail_grind` |
| Traffic cones (8, plain cone) | `js/world/legacy-props.js` | 3 | 3 | 4 | 5 | 3 | 9 | **replace** → `PROPS cone` |
| City ramps/scenery trees | `js/world/city-features.js` | 5 | 5 | 5 | 5 | 5 | 8 | W2 decides; envTrees → `tree_*` |

## 3. Prop library (new, `js/props/*.js`, registered into `PROPS`)
All 32 promised types implemented (verified by w10-props.json assert) with modelled detail, shared materials (`MATS` when present), 2-level LOD (`PROPS.make(type,{lod})`
and distance LOD for instances), instancing and `PROPS.footprint(type)` → `{r, shape, w, d, h, solid}` for W2 colliders.
Ratings (self): Geo 7 · Real 7 · Mat 6 · Fit 7 · Vis 7 · Perf 8 on average; gallery: `tools/qa/scenarios/w10-props.json`.

### Safe swap list for W2 (nothing is swapped in W2's files by W10)
| Legacy item | New call | Proof |
|---|---|---|
| `legacy-props.js` `lamp(x,z,ry)` ×4 | `PROPS.make('streetlight')` at same pose | gallery shot p1 |
| `legacy-props.js` `rail(...)` ×3 | `PROPS.make('rail_grind',{length})` | gallery |
| `legacy-props.js` cones ×8 | `PROPS.instance('cone', list)` | gallery |
| `legacy-props.js` 90 trees (trunk + 3 blobs) | `PROPS.instance('tree_broadleaf'/'tree_pine', list)` (per-tree colour via `opts.tint`) | gallery |
| city benches/lamps/signs missing | `PROPS.make('bench'|'bus_stop'|'traffic_light'|'sign_stop' …)` | gallery |

Cars (`car_sedan`, `car_hatch`, `van`) are lofted bodies (superellipse cross-sections) with dark glass, roof/pillars, arches, rimmed wheels,
emissive lamps; checked next to the real city street (shot `after-city-street.jpg`).
