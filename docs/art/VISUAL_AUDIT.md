# E-Scooter Park 3.0 - Visual Audit (W9)

Baseline = v2.9, `docs/studio/shots/baseline/*`. Budgets: no growth in draw calls / triangles, generated textures <= 48 MB GPU.

## 1. Current problems (v2.9)

| Area | Evidence | Problem | Root cause (found in code) |
|---|---|---|---|
| All | v2.9-03/04/07 | Flat grey image, no contrast between lit and shaded sides, shadows barely read | `hemi` 1.05 (grey-blue) almost as strong as the sun; sun only 2.3; no environment light, so nothing has a "sky colour" |
| All | v2.9-04, 07 | Haze / washed-out distance | fog `0xcfe0ee` 130-480 does not match the sky horizon, ACES at exposure 1.1 lifts everything to the same grey |
| Park | v2.9-03/04/05 | Concrete and asphalt look like one flat grey sheet; no grain, no specular response | baked 512 px albedo only, roughness 0.85 everywhere, no normal/roughness maps |
| Park | v2.9-04 | Red "lava-like" crack lines along the ledges | `Cliff` / `CliffLower` textures contain glowing lava veins (red/orange) - read as lava, not rock |
| Park | v2.9-04 | Brick strip and sandy dirt look pasted-on and saturated | `Brick` / `Dirt*` albedo, no detail, no tone harmony with grey concrete |
| City | v2.9-06/07/08 | Plain, matte plastic look: glass towers dull, nothing reflects the sky | `city.js fixMaterials` forces metalness <= 0.08, roughness >= 0.82 and envMapIntensity 0 on every material because the original metalness-1 materials rendered black without an environment map |
| City | v2.9-07 | Roads, pavers and facades have no micro detail | baked 128-256 px atlas textures stretched over large surfaces |
| Scooter | v2.9-04 | Rider/scooter dark and unlit | no environment lighting, hemisphere only |
| Menu | v2.9-01/02 | Menu backdrop shares the same flat sky/haze | same lighting |

## 2. Desired look

"Golden-hour street": warm, low sun (colour ~#ffd7a6, strong), cool sky fill and blue-ish shadows, haze that
matches the horizon, real tonal range (deep but not black shadows, warm highlights). Hard surfaces catch the sun
with visible micro-relief (asphalt aggregate, concrete pits and seams, pavers, brick), glass and painted metal
reflect the sky, rock reads as rock. One palette across park, city and shop.

## 3. Plan (in priority order) and status

1. Audit (this doc) - done.
2. PBR library `MATS` (js/assets/materials.js): procedural tileable canvas textures with albedo + Sobel normal +
   roughness for asphalt, concrete, skatepark concrete, pavers, brick, plaster, painted metal, steel, aluminium,
   chrome, tread plate, wood planks, grass, dirt, rubber, plastics; glass / emissive / paint presets. Lazy, cached.
3. Lookdev (js/art/lookdev.js): on `world:park-ready` / `world:city-ready` classify GLB materials by name and
   factors, add detail normal + roughness maps, restore sensible roughness/metalness and env reflections, turn the
   lava cliff into rock. Temporary PMREM environment only when `sc.environment` is missing.
4. Art direction: `GAME.setLook` values (see lookdev.js `LOOK`).
5. Proof shots, see `docs/studio/shots/W09/` and the report.

## 4. Results

See `docs/studio/reports/W09.md` (before/after shots and numbers).

## 5. Simple / empty spots for other workers (REQUESTS)

Listed with coordinates in the W09 report once the shots were reviewed.
